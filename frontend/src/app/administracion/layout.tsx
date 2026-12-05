/** Load styles shared by the four administrative workspaces. */
import type { ReactNode } from "react";
import "./administration.css";

/** Keep the existing application shell and pass through the active route. */
export default function AdministrationLayout({ children }: { children: ReactNode }) {
  return children;
}
