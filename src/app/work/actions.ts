"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { googleMapsLink } from "@/features/operations/model";
import { workClient } from "@/features/shared-work/supabase";

function field(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

export async function signIn(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const { error } = await client.auth.signInWithPassword({
    email: field(form, "email"),
    password: String(form.get("password") ?? ""),
  });
  redirect(error ? "/work?notice=login" : "/work");
}

export async function signOut() {
  const client = await workClient();
  await client?.auth.signOut({ scope: "local" });
  redirect("/work");
}

export async function assignTask(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const title = field(form, "title");
  const map = field(form, "map");
  const mapUrl = googleMapsLink(map);
  if (!title || (map && !mapUrl)) redirect("/work?notice=invalid");

  const { error } = await client.from("shared_tasks").insert({
    title,
    worker_id: field(form, "worker"),
    deadline: field(form, "deadline") || null,
    map_url: mapUrl ?? null,
  });
  revalidatePath("/work");
  redirect(error ? "/work?notice=save" : "/work?notice=assigned");
}

export async function advanceTask(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const { error } = await client.rpc("advance_shared_task", {
    task_id: field(form, "task"),
    expected: field(form, "status"),
  });
  revalidatePath("/work");
  redirect(error ? "/work?notice=save" : "/work");
}
