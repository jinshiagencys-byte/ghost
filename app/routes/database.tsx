import { useT } from "@agent-native/core/client/i18n";
import { useSetPageTitle } from "@agent-native/toolkit/app-shell";
import { AgentToggleButton } from "@agent-native/toolkit/app/chat";
import { DbAdminPage } from "@agent-native/toolkit/app/db-admin";

export function meta() {
  return [{ title: "Database" }];
}

export default function DatabasePage() {
  const t = useT();
  useSetPageTitle(t("pages.databaseTitle"));
  return (
    <div className="relative h-full">
      <div className="absolute right-3 top-3 z-20 hidden md:flex">
        <AgentToggleButton />
      </div>
      <DbAdminPage />
    </div>
  );
}
