// Teams, players, invites, rules, leaderboard. Port of backend/app/routers/teams.py.
import { z } from "zod";

import {
  activeRuleset, adminCount, audit, auditStmt, createTeam, defaultRules, mergePlayers, myTeamOut,
  playerOut, rescoreDrafts, rulesetOut, saveRuleset, teamOut, uniqueJoinCode, type RulesetRow,
} from "../core";
import { Db, newId, nowIso } from "../db";
import { cfg } from "../env";
import { body, cmpLower, fail, pathId, uuid, type Ctx, type Router } from "../http";
import { currentUser, newToken, normalizePhone, requireAdmin, requireMember, type Player, type Team } from "../security";

const name80 = z.string().min(1).max(80);
const TeamCreate = z.object({ name: name80, cricheroes_team_name: z.string().nullish(), cricheroes_team_id: z.string().nullish() });
const TeamUpdate = z.object({ name: name80.optional(), cricheroes_team_name: z.string().nullish(), cricheroes_team_id: z.string().nullish() });
const PlayerCreate = z.object({ display_name: name80, cricheroes_player_id: z.string().nullish() });
const PlayerUpdate = z.object({
  display_name: name80.optional(),
  cricheroes_player_id: z.string().nullish(),
  aliases: z.array(z.string()).nullish(),
  role: z.string().regex(/^(admin|member)$/).nullish(),
});
const MergeIn = z.object({ from_player_id: uuid, into_player_id: uuid });
const InviteCreate = z.object({
  phone: z.string().nullish(),
  player_id: uuid.nullish(),
  max_uses: z.number().int().min(1).max(100).default(1),
  expires_in_hours: z.number().int().min(1).max(720).default(72),
});
const RulesIn = z.object({ rules: z.record(z.string(), z.unknown()) });

type Invite = { id: string; team_id: string; token: string; phone: string | null; player_id: string | null; expires_at: string; max_uses: number; uses: number; revoked: number };

const isValid = (inv: Invite | null) => !!inv && !inv.revoked && inv.uses < inv.max_uses && inv.expires_at > nowIso();

async function getPlayer(db: Db, id: string): Promise<Player> {
  const p = await db.first<Player>("SELECT * FROM players WHERE id = ?", id);
  if (!p) fail(404, "Player not found");
  return p!;
}

async function ctx(c: Ctx) {
  const db = new Db(c.env.DB);
  return { db, user: await currentUser(c, db) };
}

export function teamRoutes(r: Router) {
  // ---------- teams ----------
  r.post("/teams", async (c) => {
    const { db, user } = await ctx(c);
    const b = await body(c, TeamCreate);
    const [team, me] = await createTeam(db, user, b.name, b.cricheroes_team_name ?? null, b.cricheroes_team_id ?? null);
    return myTeamOut(team, me);
  }, 201);

  r.get("/teams", async (c) => {
    const { db, user } = await ctx(c);
    const rows = await db.all<Team & { p_id: string; p_role: string }>(
      "SELECT t.*, p.id AS p_id, p.role AS p_role FROM teams t JOIN players p ON p.team_id = t.id WHERE p.user_id = ? ORDER BY t.name",
      user.id,
    );
    return rows.map((t) => myTeamOut(t, { id: t.p_id, role: t.p_role } as Player));
  });

  r.get("/teams/{team_id}", async (c) => {
    const { db, user } = await ctx(c);
    const [team, me] = await requireMember(db, pathId(c, "team_id"), user);
    return myTeamOut(team, me);
  });

  r.patch("/teams/{team_id}", async (c) => {
    const { db, user } = await ctx(c);
    const [team] = await requireAdmin(db, pathId(c, "team_id"), user);
    const b = await body(c, TeamUpdate);
    const next = { ...team, ...b } as Team;
    await db.batch([
      db.stmt("UPDATE teams SET name = ?, cricheroes_team_name = ?, cricheroes_team_id = ? WHERE id = ?",
        next.name, next.cricheroes_team_name ?? null, next.cricheroes_team_id ?? null, team.id),
      auditStmt(db, team.id, user, "team.updated", b),
    ]);
    return teamOut(next);
  });

  /** New team code; the old one stops working. */
  r.post("/teams/{team_id}/join-code", async (c) => {
    const { db, user } = await ctx(c);
    const [team, me] = await requireAdmin(db, pathId(c, "team_id"), user);
    team.join_code = await uniqueJoinCode(db);
    await db.batch([
      db.stmt("UPDATE teams SET join_code = ? WHERE id = ?", team.join_code, team.id),
      auditStmt(db, team.id, user, "team.join_code_rotated"),
    ]);
    return myTeamOut(team, me);
  });

  r.post("/teams/{team_id}/leave", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    const [, me] = await requireMember(db, tid, user);
    if (me.role === "admin" && (await adminCount(db, tid)) <= 1) fail(409, "Make someone else admin before leaving");
    await db.batch([
      db.stmt("UPDATE players SET user_id = NULL, role = 'member', joined_at = NULL WHERE id = ?", me.id),
      auditStmt(db, tid, user, "member.left", { player: me.id }),
    ]);
  }, 204);

  // ---------- players ----------
  r.get("/teams/{team_id}/players", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    return (await db.all<Player>("SELECT * FROM players WHERE team_id = ? ORDER BY display_name", tid)).map(playerOut);
  });

  r.post("/teams/{team_id}/players", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const b = await body(c, PlayerCreate);
    const p: Player = { id: newId(), team_id: tid, display_name: b.display_name, cricheroes_player_id: b.cricheroes_player_id ?? null, aliases: "[]", user_id: null, role: "member", joined_at: null };
    await db.batch([
      db.stmt("INSERT INTO players (id, team_id, display_name, cricheroes_player_id, aliases, role) VALUES (?, ?, ?, ?, '[]', 'member')", p.id, tid, p.display_name, p.cricheroes_player_id),
      auditStmt(db, tid, user, "player.added", { display_name: b.display_name, cricheroes_player_id: b.cricheroes_player_id ?? null }),
    ]);
    return playerOut(p);
  }, 201);

  r.patch("/players/{player_id}", async (c) => {
    const { db, user } = await ctx(c);
    const p = await getPlayer(db, pathId(c, "player_id"));
    await requireAdmin(db, p.team_id, user);
    const b = await body(c, PlayerUpdate);
    if (b.role !== undefined) {
      if (!p.user_id) fail(422, "Only players who joined the app can be admins");
      if (b.role === "member" && p.role === "admin" && (await adminCount(db, p.team_id)) <= 1) fail(409, "A team needs at least one admin");
    }
    if (b.display_name !== undefined) p.display_name = b.display_name;
    if (b.cricheroes_player_id !== undefined) p.cricheroes_player_id = b.cricheroes_player_id ?? null;
    if (b.aliases !== undefined) p.aliases = JSON.stringify(b.aliases ?? []);
    if (b.role) p.role = b.role;
    await db.batch([
      db.stmt("UPDATE players SET display_name = ?, cricheroes_player_id = ?, aliases = ?, role = ? WHERE id = ?", p.display_name, p.cricheroes_player_id, p.aliases, p.role, p.id),
      auditStmt(db, p.team_id, user, "player.updated", { player: p.id, ...b }),
    ]);
    return playerOut(p);
  });

  r.post("/teams/{team_id}/players/merge", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const b = await body(c, MergeIn);
    const src = await getPlayer(db, b.from_player_id);
    const dst = await getPlayer(db, b.into_player_id);
    if (src.team_id !== tid || dst.team_id !== tid) fail(404, "Player not found");
    if (src.user_id && dst.user_id) fail(409, "Both players are app users; cannot merge");
    return playerOut(await mergePlayers(db, src, dst, [auditStmt(db, tid, user, "player.merged", b)]));
  });

  r.post("/players/{player_id}/claim", async (c) => {
    const { db, user } = await ctx(c);
    const target = await getPlayer(db, pathId(c, "player_id"));
    const [, me] = await requireMember(db, target.team_id, user);
    if (target.id === me.id) return playerOut(target);
    if (target.user_id) fail(409, "Already claimed by another member");
    return playerOut(await mergePlayers(db, me, target, [auditStmt(db, target.team_id, user, "player.claimed", { player: target.id })]));
  });

  r.get("/players/{player_id}/history", async (c) => {
    const { db, user } = await ctx(c);
    const p = await getPlayer(db, pathId(c, "player_id"));
    await requireMember(db, p.team_id, user);
    const rows = await db.all<{ match_id: string; opponent: string | null; played_at: string | null; season: string | null; points: number }>(
      `SELECT m.id AS match_id, m.opponent, m.played_at, m.season, SUM(l.points) AS points
       FROM matches m JOIN points_ledger l ON l.match_id = m.id
       WHERE l.player_id = ? AND m.status = 'published'
       GROUP BY m.id ORDER BY m.played_at DESC`,
      p.id,
    );
    return { player: playerOut(p), matches: rows, total: rows.reduce((a, r) => a + r.points, 0) };
  });

  // ---------- invites ----------
  r.post("/teams/{team_id}/invites", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    const [team] = await requireAdmin(db, tid, user);
    const b = await body(c, InviteCreate);
    const phone = b.phone ? normalizePhone(b.phone) : null;
    if (b.player_id) {
      const p = await getPlayer(db, b.player_id);
      if (p.team_id !== tid || p.user_id) fail(422, "Invite can only point at an unclaimed player of this team");
    }
    const token = newToken();
    const expires = new Date(Date.now() + b.expires_in_hours * 3600_000).toISOString();
    await db.batch([
      db.stmt(
        "INSERT INTO invites (id, team_id, token, phone, player_id, created_by, expires_at, max_uses, uses, revoked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)",
        newId(), tid, token, phone, b.player_id ?? null, user.id, expires, b.max_uses,
      ),
      auditStmt(db, tid, user, "invite.created", { phone, max_uses: b.max_uses }),
    ]);
    const link = `${cfg(c.env).publicUrl}/invite/${token}`;
    const msg = `Join ${team.name} on CreasePoints to track your match points: ${link}`;
    const q = encodeURIComponent(msg);
    const wa = phone ? `https://wa.me/${phone.replace(/^\+/, "")}?text=${q}` : `https://wa.me/?text=${q}`;
    return { token, link, whatsapp_url: wa, message: msg, expires_at: expires, max_uses: b.max_uses };
  }, 201);

  r.get("/invites/{token}", async (c) => {
    const db = new Db(c.env.DB);
    const inv = await db.first<Invite>("SELECT * FROM invites WHERE token = ?", c.params.token);
    if (!inv) fail(404, "Invite not found");
    const team = await db.first<Team>("SELECT * FROM teams WHERE id = ?", inv!.team_id);
    const pl = inv!.player_id ? await db.first<Player>("SELECT * FROM players WHERE id = ?", inv!.player_id) : null;
    return { team_id: team!.id, team_name: team!.name, player_name: pl?.display_name ?? null, valid: isValid(inv) };
  });

  r.post("/invites/{token}/accept", async (c) => {
    const { db, user } = await ctx(c);
    const inv = await db.first<Invite>("SELECT * FROM invites WHERE token = ?", c.params.token);
    if (!isValid(inv)) fail(410, "Invite is expired or used up");
    if (inv!.phone && inv!.phone !== user.phone) fail(403, "This invite is for a different phone number");
    const team = (await db.first<Team>("SELECT * FROM teams WHERE id = ?", inv!.team_id))!;
    let me = await db.first<Player>("SELECT * FROM players WHERE team_id = ? AND user_id = ?", team.id, user.id);
    if (!me) {
      const target = inv!.player_id ? await db.first<Player>("SELECT * FROM players WHERE id = ?", inv!.player_id) : null;
      const now = nowIso();
      const stmts: D1PreparedStatement[] = [];
      if (target && !target.user_id) {
        me = { ...target, user_id: user.id, joined_at: now };
        stmts.push(db.stmt("UPDATE players SET user_id = ?, joined_at = ? WHERE id = ?", user.id, now, target.id));
      } else {
        me = { id: newId(), team_id: team.id, display_name: user.name || user.phone, cricheroes_player_id: null, aliases: "[]", user_id: user.id, role: "member", joined_at: now };
        stmts.push(db.stmt("INSERT INTO players (id, team_id, display_name, aliases, user_id, role, joined_at) VALUES (?, ?, ?, '[]', ?, 'member', ?)", me.id, team.id, me.display_name, user.id, now));
      }
      stmts.push(db.stmt("UPDATE invites SET uses = uses + 1 WHERE id = ?", inv!.id), auditStmt(db, team.id, user, "invite.accepted", { invite: inv!.id }));
      await db.batch(stmts);
    }
    return myTeamOut(team, me);
  });

  r.delete("/teams/{team_id}/invites/{token}", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const res = await db.run("UPDATE invites SET revoked = 1 WHERE token = ? AND team_id = ?", c.params.token, tid);
    if (!res.meta.changes) fail(404, "Invite not found");
  }, 204);

  // ---------- rules ----------
  r.get("/teams/{team_id}/rules", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    return rulesetOut(await activeRuleset(db, tid));
  });

  r.get("/teams/{team_id}/rules/versions", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    return (await db.all<RulesetRow>("SELECT * FROM rulesets WHERE team_id = ? ORDER BY version DESC", tid)).map(rulesetOut);
  });

  r.put("/teams/{team_id}/rules", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const b = await body(c, RulesIn);
    const rs = await saveRuleset(db, tid, b.rules, user);
    const n = await rescoreDrafts(db, tid);
    await audit(db, tid, user, "rules.updated", { version: rs.version, drafts_rescored: n });
    return rulesetOut(rs);
  });

  r.post("/teams/{team_id}/rules/reset", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireAdmin(db, tid, user);
    const rs = await saveRuleset(db, tid, defaultRules(), user);
    await rescoreDrafts(db, tid);
    await audit(db, tid, user, "rules.reset", { version: rs.version });
    return rulesetOut(rs);
  });

  // ---------- leaderboard ----------
  r.get("/teams/{team_id}/leaderboard", async (c) => {
    const { db, user } = await ctx(c);
    const tid = pathId(c, "team_id");
    await requireMember(db, tid, user);
    const season = c.query.get("season");
    const rows = await db.all<{ player_id: string; display_name: string; points: number | null; matches: number }>(
      `SELECT p.id AS player_id, p.display_name, SUM(l.points) AS points, COUNT(DISTINCT l.match_id) AS matches
       FROM players p JOIN points_ledger l ON l.player_id = p.id JOIN matches m ON m.id = l.match_id
       WHERE m.team_id = ? AND m.status = 'published'${season ? " AND m.season = ?" : ""}
       GROUP BY p.id, p.display_name`,
      ...(season ? [tid, season] : [tid]),
    );
    return rows
      .map((r) => ({ ...r, points: r.points ?? 0 }))
      .sort((a, b) => b.points - a.points || cmpLower(a.display_name, b.display_name));
  });
}
