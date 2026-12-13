import type { components } from "./schema";

type S = components["schemas"];
export type MyProfile = S["MyProfileOut"];
export type Profile = S["Profile"];
export type ProfileIn = S["ProfileIn"];
export type MyTeam = S["MyTeam"];
export type Team = S["TeamOut"];
export type CreatedTeam = S["CreatedTeamOut"];
export type TeamIn = S["TeamIn"];
export type TeamPatch = S["TeamPatch"];
export type Member = S["MemberOut"];
export type MemberPatch = S["MemberPatch"];
export type Invite = S["InviteOut"];
export type InvitePreview = S["PreviewOut"];
export type Joined = S["JoinOut"];
