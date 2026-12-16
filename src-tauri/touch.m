#import <LocalAuthentication/LocalAuthentication.h>
#import <Foundation/Foundation.h>
#import <dispatch/dispatch.h>

// Called on a worker thread. UI callbacks run on LocalAuthentication's queue.
int fr_touch(void) {
    @autoreleasepool {
        LAContext *context = [[LAContext alloc] init];
        LAPolicy policy = LAPolicyDeviceOwnerAuthenticationWithBiometrics;
        if (![context canEvaluatePolicy:policy error:nil]) return -1;
        context.localizedFallbackTitle = @"";
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block int accepted = 0;
        [context evaluatePolicy:policy localizedReason:@"Confirmar el acceso a FR-ObstetriCare"
                          reply:^(BOOL success, NSError *error) {
                              accepted = success ? 1 : 0;
                              dispatch_semaphore_signal(done);
                          }];
        if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC))) {
            [context invalidate];
            return 0;
        }
        return accepted;
    }
}
