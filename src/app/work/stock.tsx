import { getDb } from "@/features/shared-work/db";
import { moveStock } from "./entry-actions";

export async function Stock(){
  const stores=getDb().prepare("SELECT id,name FROM warehouses WHERE active=1 ORDER BY name").all() as {id:string;name:string}[];
  const products=getDb().prepare("SELECT id,name FROM products WHERE serial_tracked=0 AND active=1 ORDER BY name").all() as {id:string;name:string}[];
  const assignments=getDb().prepare(`SELECT ta.task_id,ta.item_id,t.title,p.name AS product_name
    FROM task_allocations ta JOIN shared_tasks t ON t.id=ta.task_id JOIN order_items i ON i.id=ta.item_id
    JOIN products p ON p.id=i.product_id WHERE t.status IN ('assigned','accepted','in_progress','returned') ORDER BY t.created_at DESC`).all() as {task_id:string;item_id:string;title:string;product_name:string}[];
  const positions=getDb().prepare(`SELECT s.id,s.quantity,s.bucket,p.name AS product_name,COALESCE(w.name,m.name) AS location_name
    FROM stock_positions s JOIN products p ON p.id=s.product_id LEFT JOIN warehouses w ON w.id=s.warehouse_id
    LEFT JOIN members m ON m.id=s.worker_id WHERE s.quantity>0 ORDER BY p.name,location_name`).all() as {id:string;quantity:number;bucket:string;product_name:string;location_name:string|null}[];
  const labels:Record<string,string>={available:"متاح",custody:"عهدة",in_transfer:"قيد التسليم",reserved:"محجوز",installed:"مركّب",damaged:"تالف",lost:"مفقود"};
  return <><section className="panel employee-card"><h2>الأرصدة والعهد</h2>{!positions.length&&<p>أضف رصيدًا للمستودع للبدء.</p>}{positions.map(p=><p key={p.id}>{p.product_name} · {p.location_name??"—"} · {labels[p.bucket]??p.bucket} · {p.quantity}</p>)}</section>
  {(["receive","send"] as const).map(mode=><details className="entry-panel panel" key={mode}><summary>{mode==="receive"?"إضافة رصيد للمستودع":"حجز وإرسال منتجات للمهمة"}</summary><form className="entry-form account-form" action={moveStock}>
    <input type="hidden" name="mode" value={mode}/><input type="hidden" name="key" value={crypto.randomUUID()}/>
    <label>المستودع<select name="warehouse" required>{stores.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    {mode==="receive"?<label>الصنف غير المتسلسل<select name="product" required>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    :<label>المهمة والبند<select name="assignment" required>{assignments.map(a=><option key={a.task_id+a.item_id} value={a.task_id+"/"+a.item_id}>{a.title} · {a.product_name}</option>)}</select></label>}
    <label>الكمية<input type="number" name="quantity" min="1" required/></label><button className="primary">{mode==="receive"?"إضافة الرصيد":"إرسال للعامل"}</button></form></details>)}</>;
}
