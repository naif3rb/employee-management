"use server";

import { redirect } from "next/navigation";
import { workClient } from "@/features/shared-work/supabase";
import { googleMapsLink } from "@/features/operations/model";

export async function saveEntry(form: FormData) {
  const read = (key: string) => String(form.get(key) ?? "").trim();
  const section = read("section");
  const client = await workClient();
  const {data} = await client?.auth.getUser() ?? {};
  if (!client || !data?.user) redirect("/work");
  const member = await client.from("members").select("role").eq("id",data.user.id).single();
  if(member.data?.role !== "owner") redirect("/work");
  const name = read("name"), code = read("code");
  const back = "/work?section=" + encodeURIComponent(section);
  let result;
  switch(section){
    case "customers":
      result = await client.from(section).insert({legal_name:name,customer_code:code,entity_type:read("type")}); break;
    case "warehouses":
      result = await client.from(section).insert({name,warehouse_code:code,city:read("city"),address:read("address")}); break;
    case "projects":
      result = await client.from(section).insert({name,project_code:code,customer_id:read("customer")}); break;
    case "products":
      result = await client.from(section).insert({name,sku:code,category:read("category"),unit:read("unit"),serial_tracked:form.has("serial")}); break;
    case "orders": {
      if(read("action")==="assign"){
        result = await client.rpc("assign_order_item",{request_id:read("request"),item:read("item"),worker:read("worker"),qty:Number(read("qty")),title:read("title")});
        break;
      }
      const products = form.getAll("product").map(String);
      const quantities = form.getAll("quantity").map(Number);
      const items = products.map((product,index)=>({product,quantity:quantities[index]})).filter(item=>item.product);
      const map = googleMapsLink(read("map"));
      if(read("map") && !map) redirect(back+"&notice=entry_invalid");
      result = await client.rpc("create_work_order",{request_id:read("request"),customer:read("customer"),project:read("project")||null,doors:Number(read("doors")),items,agreement:Number(read("total")),deposit:Number(read("deposit")),method:read("method"),start_date:read("start"),due:read("due"),address:read("address"),map:map||null,notes:read("notes")});
      break;
    }
    default: redirect("/work");
  }
  redirect(back+"&notice="+(result.error ? result.error.code==="23505" ? "duplicate" : "entry_invalid" : "saved"));
}

export async function reviewTask(form:FormData){
  const client=await workClient();
  const result=await client?.rpc("review_order_task",{task:String(form.get("task")),approve:form.get("decision")==="approve"});
  redirect(result && !result.error ? "/work?section=tasks" : "/work?section=tasks&notice=save");
}

export async function collectPayment(form: FormData) {
  const client = await workClient();
  if (!client) redirect("/work?notice=setup");
  const result = await client.rpc("record_payment", {
    command_id: String(form.get("command")), target_order: String(form.get("order")),
    payment: String(form.get("amount")), payment_date: String(form.get("date")),
    payment_method: String(form.get("method")), payment_ref: String(form.get("reference") || "") || null,
    payment_notes: String(form.get("notes") || "") || null,
  });
  redirect("/work?section=finance&notice=" + (result.error ? "payment_failed" : "saved"));
}
