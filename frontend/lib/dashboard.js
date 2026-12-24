import { createContext, useContext } from "react";

/** Shared by the dashboard layout with the new chat page and every invoice chat page. */
export const DashboardContext = createContext(null);

export function useDashboard() {
  return useContext(DashboardContext);
}
