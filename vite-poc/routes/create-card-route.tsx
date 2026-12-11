import CreateCardPage from "@/app/create-card/page";
import { AuthRequiredRoute } from "./auth-required-route";

export function CreateCardRoute() {
  return (
    <AuthRequiredRoute>
      <CreateCardPage />
    </AuthRequiredRoute>
  );
}
