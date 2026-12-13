"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { MyProfile, ProfileIn } from "./api/types";
import { useAuth } from "./auth";

export const meKey = ["me", "profile"] as const;

export function useMyProfile() {
  const { session } = useAuth();
  return useQuery({
    queryKey: meKey,
    queryFn: () => call<MyProfile>(api.GET("/me/profile")),
    enabled: !!session,
  });
}

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProfileIn) => call<MyProfile>(api.PUT("/me/profile", { body })),
    onSuccess: (data) => qc.setQueryData(meKey, data),
  });
}
