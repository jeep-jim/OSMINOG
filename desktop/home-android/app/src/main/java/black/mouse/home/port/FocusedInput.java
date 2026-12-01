package black.mouse.home.port;


import java.util.function.Supplier;

/** Every edit uses a freshly checked target; a cached focus snapshot cannot authorize a write. */
final class FocusedInput {
    interface Target {
        /** Refresh the same focused node and require its current active window. */
        boolean refresh();
        boolean protectedField();
        boolean focused();
        boolean editable();
        boolean enabled();
        boolean visible();
    }
    private FocusedInput(){}
    static String check(Target target,Supplier<String> permission){
        String denied=permission.get();if(!denied.equals("ok"))return denied;
        if(!target.refresh()||target.protectedField()||!target.focused())return "secure-field";
        if(!target.editable()||!target.enabled()||!target.visible())return "unsupported";
        // Refresh crosses into the target process. The session may have been
        // revoked or locked while that query was in flight.
        return permission.get();
    }
    static String perform(Target target,Supplier<String> permission,Supplier<String> action){
        String denied=check(target,permission);return denied.equals("ok")?action.get():denied;
    }
}
