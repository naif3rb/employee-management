"use server";

import { audit, currentMember, requireOwner } from "@/features/shared-work/auth";
import { getDb } from "@/features/shared-work/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { googleMapsLink } from "@/features/operations/model";

const id = () => crypto.randomUUID();
const val = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const cents = (value: string) => Math.round(Number(value) * 100);

export async function saveEntry(form: FormData) {
  const owner = await requireOwner();
  if (!owner) redirect("/work");
  const section = val(form, "section");
  const name = val(form, "name");
  const code = val(form, "code");
  const entityId = val(form,"request") || id();
  const back = "/work?section=" + encodeURIComponent(section);
  try {
    getDb().transaction(() => {
      switch (section) {
        case "customers":
          if (name.length < 2 || !code) throw new Error("invalid");
          getDb().prepare("INSERT INTO customers(id,legal_name,customer_code,entity_type) VALUES(?,?,?,?)").run(entityId,name,code,val(form,"type")||"company");
          audit(owner.id,"customer_created","customer",entityId); break;
        case "warehouses":
          if (name.length < 2 || !code) throw new Error("invalid");
          getDb().prepare("INSERT INTO warehouses(id,name,warehouse_code,city,address) VALUES(?,?,?,?,?)").run(entityId,name,code,val(form,"city")||null,val(form,"address")||null);
          audit(owner.id,"warehouse_created","warehouse",entityId); break;
        case "projects":
          if (name.length < 2 || !code || !getDb().prepare("SELECT 1 FROM customers WHERE id=?").get(val(form,"customer"))) throw new Error("invalid");
          getDb().prepare("INSERT INTO projects(id,name,project_code,customer_id) VALUES(?,?,?,?)").run(entityId,name,code,val(form,"customer"));
          audit(owner.id,"project_created","project",entityId); break;
        case "products":
          if (name.length < 2 || !code || !val(form,"category")) throw new Error("invalid");
          getDb().prepare("INSERT INTO products(id,name,sku,category,unit,serial_tracked) VALUES(?,?,?,?,?,?)")
            .run(entityId,name,code,val(form,"category"),val(form,"unit")||"piece",form.has("serial")?1:0);
          audit(owner.id,"product_created","product",entityId); break;
        case "orders": {
          if (val(form,"action") === "assign") {
            const itemId = val(form,"item"), workerId = val(form,"worker"), qty = Number(val(form,"qty"));
            const item = getDb().prepare("SELECT oi.order_id,oi.quantity,oi.product_id,o.operations_status FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.id=?").get(itemId) as {order_id:string;quantity:number;product_id:string;operations_status:string}|undefined;
            const worker = getDb().prepare("SELECT id FROM members WHERE id=? AND role='employee' AND status='approved'").get(workerId);
            if (!item || !worker || !Number.isSafeInteger(qty) || qty < 1 || !val(form,"title")) throw new Error("invalid");
            const assigned = (getDb().prepare("SELECT COALESCE(SUM(quantity),0) AS n FROM task_allocations WHERE item_id=?").get(itemId) as {n:number}).n;
            if (assigned + qty > item.quantity) throw new Error("invalid");
            const taskId = entityId;
            getDb().prepare("INSERT INTO shared_tasks(id,title,worker_id,order_id,deadline,map_url,instructions) SELECT ?,?,?,o.id,o.deadline,o.map_url,o.instructions FROM orders o WHERE o.id=?")
              .run(taskId,val(form,"title"),workerId,item.order_id);
            getDb().prepare("INSERT INTO task_allocations(order_id,task_id,item_id,quantity) VALUES(?,?,?,?)").run(item.order_id,taskId,itemId,qty);
            getDb().prepare("UPDATE orders SET operations_status='assigned' WHERE id=? AND operations_status NOT IN ('closed','cancelled')").run(item.order_id);
            audit(owner.id,"order_item_assigned","shared_task",taskId,{item_id:itemId,worker_id:workerId,quantity:qty});
            break;
          }
          const customer = val(form,"customer"), project = val(form,"project") || null;
          const doors = Number(val(form,"doors")), total = cents(val(form,"total")), depositText = val(form,"deposit")||"0", deposit = cents(depositText);
          const start = val(form,"start"), due = val(form,"due");
          const map = googleMapsLink(val(form,"map"));
          const products = form.getAll("product").map(String);
          const quantities = form.getAll("quantity").map(v=>Number(v));
          const items = products.map((product,index)=>({product,quantity:quantities[index]})).filter(item=>item.product);
          if (!getDb().prepare("SELECT 1 FROM customers WHERE id=?").get(customer) || (project && !getDb().prepare("SELECT 1 FROM projects WHERE id=? AND customer_id=?").get(project,customer)) ||
              !Number.isSafeInteger(doors) || doors < 1 || !items.length || items.some(x=>!Number.isSafeInteger(x.quantity)||x.quantity<1) ||
              !Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(deposit) || deposit < 0 || deposit > total ||
              (val(form,"map")&&!map) || (start&&due&&due<start)) throw new Error("invalid");
          if (getDb().prepare("SELECT 1 FROM orders WHERE id=?").get(entityId)) break;
          const orderNumber = "MD-" + entityId.slice(0,8).toUpperCase();
          getDb().prepare(`INSERT INTO orders(id,order_number,customer_id,project_id,door_count,starts_on,deadline,site_address,map_url,instructions,operations_status)
            VALUES(?,?,?,?,?,?,?,?,?,?, 'new')`).run(entityId,orderNumber,customer,project,doors,start||null,due||null,val(form,"address")||null,map||null,val(form,"notes")||null);
          const addItem = getDb().prepare("INSERT INTO order_items(id,order_id,product_id,quantity) VALUES(?,?,?,?)");
          for (const item of items) addItem.run(id(),entityId,item.product,item.quantity);
          getDb().prepare("INSERT INTO order_agreements(order_id,total_cents) VALUES(?,?)").run(entityId,total);
          if (deposit > 0) {
            getDb().prepare("INSERT INTO order_payments(id,order_id,amount_cents,paid_on,method) VALUES(?,?,?,?,?)")
              .run(entityId+"-deposit",entityId,deposit,new Date().toISOString().slice(0,10),val(form,"method")||"تحويل بنكي");
            getDb().prepare("UPDATE orders SET payment_status=? WHERE id=?").run(deposit===total?"paid":"partial",entityId);
          }
          audit(owner.id,"order_created","order",entityId,{order_number:orderNumber});
          break;
        }
        default: throw new Error("invalid");
      }
    })();
  } catch (error) {
    redirect(back + "&notice=" + ((error as Error).message.includes("UNIQUE constraint failed") ? "duplicate" : "entry_invalid"));
  }
  revalidatePath("/work");
  redirect(back+"&notice=saved");
}

export async function reviewTask(form:FormData){
  const owner = await requireOwner();
  if(!owner) redirect("/work");
  const taskId = val(form,"task"), approve = val(form,"decision")==="approve";
  const expected = "pending_review", next = approve ? "completed" : "returned";
  const result = getDb().prepare("UPDATE shared_tasks SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status=?").run(next,taskId,expected);
  if(!result.changes) redirect("/work?section=tasks&notice=save");
  if(approve) getDb().prepare("UPDATE orders SET operations_status='completed',installation_status='approved' WHERE id=(SELECT order_id FROM shared_tasks WHERE id=?) AND NOT EXISTS(SELECT 1 FROM shared_tasks WHERE order_id=(SELECT order_id FROM shared_tasks WHERE id=?) AND status<>'completed')").run(taskId,taskId);
  audit(owner.id,"task_reviewed","shared_task",taskId,{decision:next});
  revalidatePath("/work");
  redirect("/work?section=tasks&notice=saved");
}

export async function collectPayment(form: FormData) {
  const owner = await requireOwner();
  if (!owner) redirect("/work");
  const orderId=val(form,"order"), command=val(form,"command"), amount=cents(val(form,"amount")), date=val(form,"date"), method=val(form,"method");
  try {
    getDb().transaction(() => {
      const previous=getDb().prepare("SELECT order_id,amount_cents,paid_on,method FROM order_payments WHERE id=?").get(command) as {order_id:string;amount_cents:number;paid_on:string;method:string}|undefined;
      if(previous){if(previous.order_id!==orderId||previous.amount_cents!==amount||previous.paid_on!==date||previous.method!==method) throw new Error("payment");return;}
      const agreement=getDb().prepare("SELECT total_cents FROM order_agreements WHERE order_id=?").get(orderId) as {total_cents:number}|undefined;
      if(!agreement||!Number.isSafeInteger(amount)||amount<=0||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!method) throw new Error("payment");
      const paid=(getDb().prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM order_payments WHERE order_id=?").get(orderId) as {n:number}).n;
      if(paid+amount>agreement.total_cents) throw new Error("payment");
      getDb().prepare("INSERT INTO order_payments(id,order_id,amount_cents,paid_on,method,reference,notes) VALUES(?,?,?,?,?,?,?)")
        .run(command,orderId,amount,date,method,val(form,"reference")||null,val(form,"notes")||null);
      getDb().prepare("UPDATE orders SET payment_status=? WHERE id=?").run(paid+amount===agreement.total_cents?"paid":"partial",orderId);
      audit(owner.id,"payment_recorded","order",orderId,{amount_cents:amount});
    })();
  } catch { redirect("/work?section=finance&notice=payment_failed"); }
  revalidatePath("/work");
  redirect("/work?section=finance&notice=saved");
}

function position(warehouseId:string|null,workerId:string|null,productId:string,itemId:string|null,bucket:string) {
  const found=getDb().prepare("SELECT id FROM stock_positions WHERE warehouse_id IS ? AND worker_id IS ? AND product_id=? AND item_id IS ? AND bucket=?")
    .get(warehouseId,workerId,productId,itemId,bucket) as {id:string}|undefined;
  if(found)return found.id;
  const key=id();
  getDb().prepare("INSERT INTO stock_positions(id,warehouse_id,worker_id,product_id,item_id,bucket,quantity) VALUES(?,?,?,?,?,?,0)")
    .run(key,warehouseId,workerId,productId,itemId,bucket);
  return key;
}

function postMovement(args:{key:string;source:string|null;destination:string;quantity:number;kind:string;taskId?:string|null;warehouseId?:string|null;workerId?:string|null;orderId?:string|null;itemId?:string|null;notes?:string|null}) {
  const {key,source,destination,quantity,kind}=args;
  const old=getDb().prepare("SELECT id,quantity,movement_type FROM inventory_movements WHERE idempotency_key=?").get(key) as {id:string;quantity:number;movement_type:string}|undefined;
  if(old){if(old.quantity!==quantity||old.movement_type!==kind)throw new Error("stock retry conflict");return old.id;}
  const dest=getDb().prepare(`SELECT sp.product_id,sp.warehouse_id,sp.worker_id,o.id AS order_id FROM stock_positions sp
    LEFT JOIN order_items oi ON oi.id=sp.item_id LEFT JOIN orders o ON o.id=oi.order_id WHERE sp.id=?`).get(destination) as {product_id:string;warehouse_id:string|null;worker_id:string|null;order_id:string|null}|undefined;
  if(!dest||!Number.isSafeInteger(quantity)||quantity<=0)throw new Error("stock invalid");
  if(source){const change=getDb().prepare("UPDATE stock_positions SET quantity=quantity-? WHERE id=? AND quantity>=?").run(quantity,source,quantity);if(!change.changes)throw new Error("stock short");}
  getDb().prepare("UPDATE stock_positions SET quantity=quantity+? WHERE id=?").run(quantity,destination);
  const from=source?getDb().prepare("SELECT worker_id,warehouse_id FROM stock_positions WHERE id=?").get(source) as {worker_id:string|null;warehouse_id:string|null}:null;
  getDb().prepare(`INSERT INTO inventory_movements(id,warehouse_id,worker_id,product_id,order_id,item_id,task_id,quantity,movement_type,idempotency_key,source_position,destination_position,notes)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id(),args.warehouseId??dest.warehouse_id??from?.warehouse_id??null,args.workerId??dest.worker_id??from?.worker_id??null,dest.product_id,dest.order_id??args.orderId??null,args.itemId??null,args.taskId??null,quantity,kind,key,source,destination,args.notes??null);
}

export async function moveStock(form: FormData) {
  const member=await currentMember();
  if(!member||member.status!=="approved")redirect("/work");
  const read=(key:string)=>val(form,key), mode=read("mode"), key=read("key"), qty=Number(read("quantity")), warehouse=read("warehouse");
  try {
    getDb().transaction(() => {
      if(mode==="accept"){
        if(member.role!=="employee")throw new Error("forbidden");
        const delivery=getDb().prepare("SELECT d.*,t.worker_id,t.order_id FROM stock_deliveries d JOIN shared_tasks t ON t.id=d.task_id WHERE d.id=?").get(key) as {id:string;task_id:string;item_id:string;warehouse_id:string;quantity:number;transfer_position:string;received_at:string|null;worker_id:string;order_id:string}|undefined;
        if(!delivery||delivery.worker_id!==member.id)throw new Error("forbidden");
        if(delivery.received_at)return;
        const product=getDb().prepare("SELECT product_id FROM order_items WHERE id=?").get(delivery.item_id) as {product_id:string};
        const custody=position(null,member.id,product.product_id,delivery.item_id,"custody");
        postMovement({key:"received-"+key,source:delivery.transfer_position,destination:custody,quantity:delivery.quantity,kind:"issue",taskId:delivery.task_id,warehouseId:delivery.warehouse_id,workerId:member.id,orderId:delivery.order_id,itemId:delivery.item_id});
        getDb().prepare("UPDATE stock_deliveries SET received_at=CURRENT_TIMESTAMP WHERE id=? AND received_at IS NULL").run(key);
      } else {
        if(member.role!=="owner")throw new Error("forbidden");
        if(mode==="receive"){
          const productId=read("product");
          const product=getDb().prepare("SELECT id FROM products WHERE id=? AND active=1 AND serial_tracked=0").get(productId);
          if(!product||!getDb().prepare("SELECT 1 FROM warehouses WHERE id=? AND active=1").get(warehouse))throw new Error("stock invalid");
          const dest=position(warehouse,null,productId,null,"available");
          postMovement({key,source:null,destination:dest,quantity:qty,kind:"receipt",warehouseId:warehouse});
        } else if(mode==="send"){
          const [taskId,itemId]=read("assignment").split("/");
          const assignment=getDb().prepare(`SELECT ta.quantity AS capacity,t.worker_id,t.order_id,oi.product_id
            FROM task_allocations ta JOIN shared_tasks t ON t.id=ta.task_id JOIN order_items oi ON oi.id=ta.item_id
            WHERE ta.task_id=? AND ta.item_id=? AND t.status IN ('assigned','accepted','in_progress','returned')`).get(taskId,itemId) as {capacity:number;worker_id:string;order_id:string;product_id:string}|undefined;
          const store=getDb().prepare("SELECT id FROM warehouses WHERE id=? AND active=1").get(warehouse);
          if(!assignment||!store)throw new Error("stock invalid");
          const old=getDb().prepare("SELECT task_id,item_id,warehouse_id,quantity FROM stock_deliveries WHERE id=?").get(key) as {task_id:string;item_id:string;warehouse_id:string;quantity:number}|undefined;
          if(old){if(old.task_id!==taskId||old.item_id!==itemId||old.warehouse_id!==warehouse||old.quantity!==qty)throw new Error("stock retry conflict");return;}
          const sent=(getDb().prepare("SELECT COALESCE(SUM(quantity),0) AS n FROM stock_deliveries WHERE task_id=? AND item_id=?").get(taskId,itemId) as {n:number}).n;
          if(!Number.isSafeInteger(qty)||qty<1||sent+qty>assignment.capacity)throw new Error("stock invalid");
          const source=position(warehouse,null,assignment.product_id,null,"available");
          const reserved=position(warehouse,null,assignment.product_id,itemId,"reserved");
          const transfer=position(null,assignment.worker_id,assignment.product_id,itemId,"in_transfer");
          postMovement({key:key+"-reserve",source,destination:reserved,quantity:qty,kind:"reserve",taskId,warehouseId:warehouse,workerId:assignment.worker_id,orderId:assignment.order_id,itemId});
          postMovement({key:key+"-dispatch",source:reserved,destination:transfer,quantity:qty,kind:"dispatch",taskId,warehouseId:warehouse,workerId:assignment.worker_id,orderId:assignment.order_id,itemId});
          getDb().prepare("INSERT INTO stock_deliveries(id,task_id,item_id,warehouse_id,quantity,transfer_position) VALUES(?,?,?,?,?,?)").run(key,taskId,itemId,warehouse,qty,transfer);
        } else throw new Error("stock invalid");
      }
      audit(member.id,mode==="accept"?"stock_received":mode==="send"?"stock_sent":"stock_added", "inventory", key, {quantity:qty});
    })();
  } catch { redirect("/work?section="+(mode==="accept"?"tasks":"inventory_movements")+"&notice=stock_failed"); }
  revalidatePath("/work");
  redirect("/work?section="+(mode==="accept"?"tasks":"inventory_movements")+"&notice=saved");
}
