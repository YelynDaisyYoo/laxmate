import type { components } from "./schema";

type S = components["schemas"];
export type MyProfile = S["MyProfileOut"];
export type Profile = S["Profile"];
export type ProfileIn = S["ProfileIn"];
export type MyTeam = S["MyTeam"];
