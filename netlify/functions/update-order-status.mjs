import { ApiError, handleError, parseBody, response, services, verifyUser } from "./admin.mjs";
const statuses=["New Order","Accepted","Preparing","Ready","Packed","Out for Delivery","Delivered","Rejected","Cancelled"];
const transitions={"New Order":["Accepted","Rejected","Cancelled"],Accepted:["Preparing","Cancelled"],Preparing:["Ready","Cancelled"],Ready:["Out for Delivery","Cancelled"],Packed:["Out for Delivery","Cancelled"],"Out for Delivery":["Delivered","Cancelled"]};
const staffRoles=["owner","admin","kitchen","delivery"];
export async function handler(event) {
  if(event.httpMethod==="OPTIONS")return response(event,204,null);
  if(event.httpMethod!=="POST")return response(event,405,{error:"Use POST for order updates."});
  try {
    const user=await verifyUser(event),role=String(user.role||"").toLowerCase();
    if(!staffRoles.includes(role))throw new ApiError(403,"Kitchen staff access is required.");
    const data=parseBody(event);
    if(typeof data.orderId!=="string"||data.orderId.length>180)throw new ApiError(400,"Invalid order ID.");
    if(typeof data.status!=="string"||!statuses.includes(data.status))throw new ApiError(400,"Invalid order status.");
    const allowed=role==="owner"||role==="admin"||(role==="kitchen"&&["Accepted","Preparing","Ready","Packed","Rejected"].includes(data.status))||(role==="delivery"&&["Out for Delivery","Delivered"].includes(data.status));
    if(!allowed)throw new ApiError(403,"Your staff role cannot make this order update.");
    const reason=typeof data.reason==="string"?data.reason.trim():"";
    if(["Rejected","Cancelled"].includes(data.status)&&(reason.length<3||reason.length>300))throw new ApiError(400,"Add a reason (3–300 characters).");
    const {db,FieldValue}=services(),ref=db.collection("orders").doc(data.orderId);
    await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);if(!snap.exists)throw new ApiError(404,"Order not found.");
      const current=String(snap.get("status")||"");
      if(!transitions[current]?.includes(data.status))throw new ApiError(409,"Order cannot move from "+current+" to "+data.status+".");
      const history=Array.isArray(snap.get("statusHistory"))?snap.get("statusHistory"):[];
      tx.update(ref,{status:data.status,updatedAt:FieldValue.serverTimestamp(),statusHistory:[...history,{status:data.status,at:new Date(),actorId:user.uid,...(reason?{reason}:{})}]});
    });
    return response(event,200,{orderId:data.orderId,status:data.status});
  }catch(error){return handleError(event,error);}
}
