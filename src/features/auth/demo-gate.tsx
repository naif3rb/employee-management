"use client";

import { useSyncExternalStore } from "react";
import Workspace from "@/features/operations/workspace";
import AccountScreen from "./account-screen";
import { getDemoRole, subscribeToDemoRole } from "./access";

const getServerRole = () => undefined;

export default function DemoGate() {
  const role = useSyncExternalStore(subscribeToDemoRole, getDemoRole, getServerRole);
  if (role === undefined) return <main className="account-loading" aria-busy="true">ميدان</main>;
  return role ? <Workspace initialManager={role === "manager"} /> : <AccountScreen mode="login" />;
}
