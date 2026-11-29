// The line above the terminal after "Sign in" on the Accounts page (DESIGN.md 6y): the sign-in is
// finished in the terminal, and this is the way back to Accounts, where the status is read again.
import { ArrowLeftIcon, XIcon } from "lucide-react";

import { forgetAccountLogin, useAccountLoginReturn } from "~/lib/accountLoginReturn";
import { openSettings } from "~/lib/settingsRoute";
import { Button } from "../ui/button";

export function LoginReturnBanner() {
  const login = useAccountLoginReturn();
  if (!login) return null;
  return (
    <div
      role="region"
      aria-label="Account sign-in"
      data-login-return=""
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-card/60 px-3 py-2 text-xs text-foreground"
    >
      <span className="min-w-0 flex-1 text-pretty">
        Signing in to <span className="font-medium">{login.accountId}</span>. Finish the sign-in in this terminal, then go back to Accounts to see the result
      </span>
      <Button
        size="xs"
        onClick={() => {
          forgetAccountLogin();
          openSettings("accounts");
        }}
      >
        <ArrowLeftIcon />
        Back to Accounts
      </Button>
      <Button size="icon-xs" variant="ghost" aria-label="Hide this note" onClick={forgetAccountLogin}>
        <XIcon />
      </Button>
    </div>
  );
}
