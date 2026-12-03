import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
const SLOT_STEP_MINUTES=15;
const FORTALEZA_OFFSET="-03:00";
type TimeRange={starts_at:string;ends_at:string};
function localDateTime(date:string,time:string){return new Date(`${date}T${time.slice(0,5)}:00${FORTALEZA_OFFSET}`);}
function minutes(time:string){const [h,m]=time.slice(0,5).split(":").map(Number);return h*60+m;}
function overlaps(start:Date,end:Date,range:TimeRange){return start<new Date(range.ends_at)&&end>new Date(range.starts_at);}
export async function getAvailableTimes(serviceId:string,barberId:string,date:string){
 if(!serviceId||!barberId||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))return [];
 const noon=localDateTime(date,"12:00");
 if(Number.isNaN(noon.getTime())||noon.toISOString().slice(0,10)!==date)return [];
 const dayStart=localDateTime(date,"00:00"),dayEnd=new Date(dayStart.getTime()+24*60*60*1000);
 const weekday=noon.getUTCDay(),now=new Date(),db=createAdminClient();
 const results=await Promise.all([
  db.from("services").select("id,duration_minutes").eq("id",serviceId).eq("active",true).maybeSingle(),
  db.from("barbers").select("id").eq("id",barberId).eq("active",true).maybeSingle(),
  db.from("barber_working_hours").select("opens_at,closes_at,break_starts_at,break_ends_at").eq("barber_id",barberId).eq("weekday",weekday).eq("active",true).maybeSingle(),
  db.from("barber_time_off").select("starts_at,ends_at").eq("barber_id",barberId).lt("starts_at",dayEnd.toISOString()).gt("ends_at",dayStart.toISOString()),
  db.from("appointments").select("starts_at,ends_at").eq("barber_id",barberId).in("status",["pending","confirmed","checked_in"]).lt("starts_at",dayEnd.toISOString()).gt("ends_at",dayStart.toISOString())
 ]);
 const queryError=results.find(result=>result.error)?.error;
 if(queryError)throw new Error("Não foi possível consultar a disponibilidade. Tente novamente.");
 const [{data:service},{data:barber},{data:hours},{data:timeOff},{data:appointments}]=results;
 if(!service||!barber||!hours)return [];
 const duration=service.duration_minutes,openMinute=minutes(hours.opens_at),closeMinute=minutes(hours.closes_at);
 const breakStart=hours.break_starts_at?minutes(hours.break_starts_at):null,breakEnd=hours.break_ends_at?minutes(hours.break_ends_at):null;
 const blocked=(timeOff??[]) as TimeRange[],busy=(appointments??[]) as TimeRange[],available:string[]=[];
 for(let startMinute=openMinute;startMinute+duration<=closeMinute;startMinute+=SLOT_STEP_MINUTES){
  const endMinute=startMinute+duration;
  if(breakStart!==null&&breakEnd!==null&&startMinute<breakEnd&&endMinute>breakStart)continue;
  const time=`${String(Math.floor(startMinute/60)).padStart(2,"0")}:${String(startMinute%60).padStart(2,"0")}`;
  const start=localDateTime(date,time),end=new Date(start.getTime()+duration*60000);
  if(start<=now||blocked.some(r=>overlaps(start,end,r))||busy.some(r=>overlaps(start,end,r)))continue;
  available.push(time);
 }
 return available;
}
