"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui/states";

export default function AdminIndex() {
  const router = useRouter();
  useEffect(() => router.replace("/admin/drills"), [router]);
  return <Loading />;
}
