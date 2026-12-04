// Wire types shared by hub and client.

export type ContractStatus = 'modified' | 'renamed' | 'deleted' | 'untracked' | 'binary';

export interface CardContract {
  path: string;
  status: ContractStatus;
  renamedFrom?: string;
  plus: number;
  minus: number;
  diffHash: string; // sha256 of the full redacted diff, before display truncation
  diff: string | null; // redacted, at most 3 KB; null when omitted for size
  truncated: boolean;
  commit?: string; // latest commit on the branch touching this path, if committed
  uncommitted: boolean;
}

export interface CardPayload {
  sessionId: string;
  task?: string; // the session's title: first line of its first message, secrets masked, 80 chars
  base?: string; // merge-base with the default branch: where this branch starts
  ahead?: number; // commits of its own since base
  github?: string; // the member's GitHub login, for initials and names in the app
  worktreeId: string;
  obs: number;
  branch: string;
  head: string;
  snapshotAt: string; // ISO time the snapshot started
  complete: boolean;
  incompleteReason?: string;
  redactionFailed?: boolean;
  title: string;
  filesChanged: string[]; // capped at 200
  filesMore: number;
  commits: { sha: string; subject: string }[];
  rewritten: boolean;
  contractListHash: string;
  contracts: CardContract[];
}

export interface ContractLine {
  ref: string;
  member: string;
  memberId: string;
  worktreeId: string;
  branch: string;
  path: string;
  status: ContractStatus;
  renamedFrom?: string;
  plus: number;
  minus: number;
  firstSeen: string; // hub time of the first card showing this diff
  state: 'current' | 'on-default' | 'withdrawn' | 'expired';
  reason?: string;
  commit?: string;
  rev: number;
}

export interface SessionInfo {
  id: string;
  ref: string; // member/agent#n
  member: string;
  memberId: string;
  agent: string;
  branch: string;
  worktreeId: string;
  name: string;
  title: string;
  task?: string;
  github?: string;
  base?: string; // from the session's latest card: where its branch leaves the default branch
  ahead?: number;
  files?: number;
  state: 'working' | 'waiting' | 'inactive' | 'ended';
  lastSeen: string;
}

export interface Snapshot {
  rev: number;
  epoch: string;
  hubTime: string;
  team: { id: string; name: string; lang: string };
  me: { memberId: string; name: string; github?: string };
  members?: { memberId: string; name: string; github?: string }[]; // everyone in the team, sessions or not
  contracts: ContractLine[];
  sessions: SessionInfo[];
  brief: { version: number; text: string; author: string; at: string } | null;
  commits: { member: string; branch: string; count: number; rev: number }[];
  lastObs?: number;
  resync?: boolean;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  request_id?: string;
}
