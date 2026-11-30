import { Toaster } from "@agent-native/toolkit/ui/sonner";

export function GhostToaster() {
  return (
    <Toaster
      position="bottom-right"
      offset={{ bottom: 24, right: 20 }}
      mobileOffset={{ bottom: 16, right: 16 }}
      duration={4200}
      toastOptions={{
        classNames: {
          toast: "rounded-[10px] border-border shadow-md",
          title: "text-[13px] font-medium",
          description: "text-xs",
          success: "border-primary/20",
          error: "border-destructive/50",
        },
      }}
    />
  );
}
