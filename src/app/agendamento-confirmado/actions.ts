"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export async function dismissArrivalCode(){
 const jar=await cookies();jar.delete("yp_arrival_code");redirect("/agendamentos");
}
