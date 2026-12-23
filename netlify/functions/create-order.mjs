import { ApiError, handleError, parseBody, response, services, verifyUser } from "./admin.mjs";
const catalog = {
  1:{name:"Gongura Mamsam",price:329},2:{name:"Hyderabadi Dum Biryani",price:289},3:{name:"Natu Kodi Vepudu",price:349},4:{name:"Andhra Bhojanam",price:239},5:{name:"Royyala Iguru",price:369},6:{name:"Gutthi Vankaya",price:219},
  7:{name:"Dosa",price:70,variants:{"Ghee Karam Dosa":100,"Onion Dosa":90,"Plain Dosa":70,"Masala Dosa":100}},8:{name:"Avakaya Pickle",price:149},9:{name:"Pesarattu & Upma",price:169},10:{name:"Kodi Kura",price:279},11:{name:"Filter Coffee",price:65},12:{name:"Idli",price:80},13:{name:"Urid Vada",price:80},14:{name:"Uttapam",price:80}
};
// Approximate nearby Varanasi PIN areas around Hyderabad Gate (221005).
// Postal boundaries are not exact 15 km delivery-radius circles.
const deliveryPinCodes = new Set(["221001", "221002", "221003", "221004", "221005", "221007", "221008", "221010", "221011", "221103", "221108"]);
export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return response(event,204,null);
  if (event.httpMethod !== "POST") return response(event,405,{error:"Use POST for order requests."});
  try {
    const user=await verifyUser(event), data=parseBody(event);
    const entered=typeof data.phone==="string"?data.phone.replace(/\D/g,"").replace(/^91/,""):"";
    const phone=/^[6-9]\d{9}$/.test(entered)?"+91"+entered:(typeof user.phone_number==="string"?user.phone_number:"");
    if(!phone)throw new ApiError(400,"Enter a valid 10-digit Indian phone number.");
    if(typeof data.idempotencyKey!=="string"||!/^[a-zA-Z0-9-]{12,80}$/.test(data.idempotencyKey))throw new ApiError(400,"Invalid order request.");
    if(typeof data.customerName!=="string"||data.customerName.trim().length<2||data.customerName.length>100)throw new ApiError(400,"Add a valid name.");
    if(typeof data.address!=="string"||data.address.trim().length<12||data.address.length>500)throw new ApiError(400,"Add a complete delivery address.");
    const pinMatch=data.address.match(/\b\d{6}\b/);
    if(!pinMatch||!deliveryPinCodes.has(pinMatch[0]))throw new ApiError(400,"We deliver only in local Varanasi, within about 15 km of Hyderabad Gate. Add a valid local 6-digit PIN code to your delivery address.");
    if(data.landmark!==undefined&&(typeof data.landmark!=="string"||data.landmark.trim().length>160))throw new ApiError(400,"Delivery landmark must be 160 characters or fewer.");
    if(data.instructions!==undefined&&(typeof data.instructions!=="string"||data.instructions.trim().length>500))throw new ApiError(400,"Cooking instructions must be 500 characters or fewer.");
    if(data.paymentMethod!=="Cash on delivery")throw new ApiError(400,"Online payments are not enabled yet. Choose cash on delivery.");
    if(!Array.isArray(data.items)||data.items.length<1||data.items.length>20)throw new ApiError(400,"Your cart is empty or too large.");
    const items=data.items.map(raw=>{
      if(!raw||typeof raw!=="object")throw new ApiError(400,"Invalid cart item.");
      const dish=Number.isInteger(raw.dishId)?catalog[raw.dishId]:null;
      if(!dish)throw new ApiError(400,"A dish is no longer available.");
      if(!Number.isInteger(raw.quantity)||raw.quantity<1||raw.quantity>20)throw new ApiError(400,"Invalid dish quantity.");
      const variant=raw.variant===undefined?undefined:String(raw.variant);
      if(raw.variant!==undefined&&(!dish.variants||!variant||!(variant in dish.variants)))throw new ApiError(400,"That dish option is not available.");
      const unitPrice=variant&&dish.variants?dish.variants[variant]:dish.price;
      return {dishId:raw.dishId,name:variant?dish.name+" — "+variant:dish.name,variant:variant||null,quantity:raw.quantity,unitPrice,spice:["Mild","Medium","Guntur hot"].includes(String(raw.spice))?raw.spice:"Medium"};
    });
    const subtotal=items.reduce((sum,item)=>sum+item.unitPrice*item.quantity,0), deliveryFee=subtotal>=499?0:29,total=subtotal+deliveryFee;
    const orderId=user.uid+"_"+data.idempotencyKey, {db,FieldValue}=services(), ref=db.collection("orders").doc(orderId);
    await db.runTransaction(async tx=>{
      const old=await tx.get(ref); if(old.exists)return;
      tx.create(ref,{customerId:user.uid,customerName:data.customerName.trim(),phone,address:data.address.trim(),landmark:typeof data.landmark==="string"?data.landmark.trim():"",paymentMethod:"Cash on delivery",paymentStatus:"Pending",instructions:typeof data.instructions==="string"?data.instructions.trim():"",items,subtotal,deliveryFee,total,status:"New Order",statusHistory:[{status:"New Order",at:new Date(),actorId:user.uid}],createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    });
    return response(event,200,{orderId,subtotal,deliveryFee,total});
  } catch(error) { return handleError(event,error); }
}
