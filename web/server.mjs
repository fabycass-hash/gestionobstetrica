import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import Stripe from "stripe";
import { createHash, randomBytes, sign, createPublicKey } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { store, check } from "./store.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
export function server(dir, env = {}) {
  if (env.REQUIRE_EXISTING === "1" && !existsSync(join(dir, "web.db")))
    throw Error(
      "Falta la base esperada. Se detuvo el inicio para evitar abrir una base vacía.",
    );
  const data = store(dir),
    sessions = new Map(),
    app = express();
  const origin = env.APP_ORIGIN;
  if (
    origin &&
    (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  )
    throw Error("APP_ORIGIN debe ser un origen HTTPS sin ruta");
  const privateKey = env.LICENSE_FILE ? readFileSync(env.LICENSE_FILE) : null;
  if (
    privateKey &&
    !createPublicKey(privateKey)
      .export({ type: "spki", format: "der" })
      .subarray(-32)
      .equals(readFileSync(join(root, "src-tauri/src/license.pub")))
  )
    throw Error("Clave de licencias incompatible");
  const stripe =
    origin && privateKey && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET
      ? new Stripe(env.STRIPE_SECRET_KEY)
      : null;
  const backupDir = env.BACKUP_DIR || join(dir, "backups");
  if (env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          upgradeInsecureRequests: origin ? [] : null,
        },
      },
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.post(
    "/api/stripe",
    express.raw({ type: "application/json", limit: "1mb" }),
    (req, res) => {
      check(stripe, "Pagos desactivados.", 503);
      let event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          req.get("stripe-signature"),
          env.STRIPE_WEBHOOK_SECRET,
        );
      } catch {
        check(false, "Firma inválida.");
      }
      if (
        [
          "checkout.session.completed",
          "checkout.session.async_payment_succeeded",
        ].includes(event.type)
      ) {
        const c = event.data.object;
        if (c.metadata?.app === "fr-anual" && c.payment_status === "paid") {
          check(
            c.currency === "usd" &&
              c.amount_total === 4900 &&
              c.mode === "payment" &&
              c.payment_intent,
            "Pago incorrecto.",
          );
          data.grant(c.payment_intent, c.client_reference_id);
        }
      }
      res.sendStatus(200);
    },
  );
  app.use("/api", (req, res, next) => {
    check(
      !origin || !req.get("origin") || req.get("origin") === origin,
      "Origen inválido.",
      403,
    );
    next();
  });
  app.get("/api/health", (req, res) => {
    data.db.prepare("SELECT 1 FROM accounts LIMIT 1").get();
    res.json({ ok: true });
  });
  const limit = rateLimit({
    windowMs: 600000,
    limit: 20,
    skipSuccessfulRequests: true,
    message: { message: "Demasiados intentos. Espera diez minutos." },
  });
  app.post(
    "/api/access",
    limit,
    express.json({ limit: "3kb" }),
    async (req, res) => {
      const { login, password, mode } = req.body;
      check(["trial", "annual", "login"].includes(mode), "Opción no válida.");
      check(
        mode !== "annual" || stripe,
        "Los pagos no están habilitados todavía.",
        503,
      );
      const s =
        mode === "login"
          ? await data.loginUser(login, password)
          : await data.register(login, password, mode);
      const token = randomBytes(32).toString("hex");
      sessions.set(token, { ...s, last: Date.now() });
      res.json({ token, db: data.snapshot(s), payments: !!stripe });
    },
  );
  app.use("/api", (req, res, next) => {
    const token = req.get("authorization")?.replace(/^Bearer /, "");
    const s = sessions.get(token);
    check(s && Date.now() - s.last < 1800000, "Sesión cerrada", 401);
    if (req.path !== "/updates") s.last = Date.now();
    req.account = s;
    req.token = token;
    next();
  });
  app.post("/api/logout", (req, res) => {
    sessions.delete(req.token);
    res.json({});
  });
  app.post("/api/heartbeat", (req, res) => res.json({}));
  app.post(
    "/api/password",
    limit,
    express.json({ limit: "3kb" }),
    async (req, res) => {
      const s = req.account;
      await data.rotate(s, req.body.current, req.body.password);
      for (const [t, other] of sessions)
        if (t !== req.token && other.id === s.id) sessions.delete(t);
      res.json({});
    },
  );
  app.get("/api/updates", (req, res) => {
    const s = req.account;
    res.json(
      +req.query.rev === data.revision(s.id) &&
        req.query.plan === data.plan(s.id)
        ? null
        : data.snapshot(s),
    );
  });
  app.get("/api/file/:id", (req, res) =>
    res.json(data.snapshot(req.account, req.params.id)),
  );
  app.post("/api/save", express.json({ limit: "30mb" }), async (req, res) => {
    res.json(await data.save(req.account, req.body.rev, req.body.batch));
  });
  app.post("/api/import", express.json({ limit: "75mb" }), (req, res) => {
    res.json(data.importData(req.account, req.body.rev, req.body.data));
  });
  app.post("/api/checkout", async (req, res) => {
    check(stripe, "El cobro anual aún no está habilitado.", 503);
    const s = req.account;
    check(
      ["Prueba", "Vencido"].includes(data.plan(s.id)),
      "Ya tienes acceso vigente.",
    );
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        metadata: { app: "fr-anual" },
        client_reference_id: s.id,
        line_items: [
          {
            price_data: {
              unit_amount: 4900,
              currency: "usd",
              product_data: { name: "Ayelen · acceso por un año" },
            },
            quantity: 1,
          },
        ],
        success_url: origin + "/?pago=volver",
        cancel_url: origin + "/?pago=cancelado",
      },
      { idempotencyKey: s.id + "-" + Math.floor(Date.now() / 3600000) },
    );
    res.json({ url: session.url });
  });
  app.get("/api/license", (req, res) => {
    const s = req.account;
    check(
      privateKey && data.plan(s.id) === "Anual",
      "Necesitas una cuenta anual activa.",
      403,
    );
    const { paid } = data.db
      .prepare("SELECT paid FROM accounts WHERE id=?")
      .get(s.id);
    const payload =
      createHash("sha256")
        .update("FR-local-v1:" + s.login)
        .digest("hex") +
      ":" +
      paid;
    res.json(
      payload +
        "." +
        sign(null, Buffer.from(payload), privateKey).toString("base64url"),
    );
  });
  app.use(express.static(join(root, "dist"), { dotfiles: "deny" }));
  app.use((err, req, res, next) =>
    res.status(err.status || 500).json({
      message: err.public
        ? err.message
        : err.status === 413
          ? "Archivo demasiado grande."
          : "No se pudo completar la operación. Confirma el estado antes de repetir.",
    }),
  );
  const timer = setInterval(() => {
    for (const [token, s] of sessions)
      if (Date.now() - s.last >= 1800000) sessions.delete(token);
    data
      .daily(backupDir)
      .catch(() => console.error("Error al respaldar la base cifrada"));
  }, 60000).unref();
  return {
    app,
    data,
    stop() {
      clearInterval(timer);
      data.db.close();
    },
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.umask(0o077);
  const env = process.env;
  if (!env.DATA_DIR) throw Error("Define DATA_DIR en un volumen privado");
  const service = server(env.DATA_DIR, env);
  if (process.argv[2] === "owner") {
    const chunks = [];
    for await (const part of process.stdin) chunks.push(part);
    const pass = Buffer.concat(chunks).toString().trimEnd();
    const user = await service.data.register(process.argv[3], pass, "owner");
    const verified = await service.data.loginUser(user.login, pass);
    console.log("Cuenta verificada:", service.data.plan(verified.id));
    await service.data.daily(env.BACKUP_DIR || join(env.DATA_DIR, "backups"));
    service.stop();
  } else {
    const host = env.APP_ORIGIN ? "0.0.0.0" : "127.0.0.1";
    const port = Number(env.PORT || 4310);
    service.app.listen(port, host, () =>
      console.log("Servicio web activo", host, port),
    );
  }
}
