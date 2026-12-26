// A replayed database plus the callers the access tests act as.
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { applyMigration, replayScoreMigrations } from './replay-score-migrations.js'

export async function openDatabase(options) {
  const db = await PGlite.create({ extensions: { pgcrypto } })
  const inTransaction = (sql) => db.transaction((tx) => tx.exec(sql))
  await replayScoreMigrations((sql) => db.exec(sql), inTransaction, options)

  let codeNumber = 0

  /** Runs one statement the way PostgREST does for this person's token. */
  async function as(person, sql, params = [], headers = {}) {
    return db.transaction(async (tx) => {
      const claims = person
        ? { sub: person.id, role: 'authenticated', is_anonymous: person.anonymous }
        : { role: 'anon' }
      await tx.query(
        `select set_config('request.jwt.claims', $1, true),
                set_config('request.jwt.claim.sub', $2, true),
                set_config('request.headers', $3, true)`,
        [JSON.stringify(claims), person?.id ?? '', JSON.stringify(headers)]
      )
      await tx.exec(`set local role ${person ? 'authenticated' : 'anon'}`)
      return (await tx.query(sql, params)).rows
    })
  }

  async function person(name, { anonymous = false, password = null, playerId = null } = {}) {
    const id = randomUUID()
    await db.query(
      `insert into auth.users (id, is_anonymous, encrypted_password, raw_user_meta_data)
       values ($1, $2, case when $3::text is null then null
         else extensions.crypt($3, extensions.gen_salt('bf', 4)) end, $4)`,
      [id, anonymous, password, JSON.stringify({ display_name: name })]
    )
    if (playerId) {
      await db.query('update public.profiles set public_player_id = $2 where id = $1', [id, playerId])
    }
    return { id, name, anonymous }
  }

  /** A table made the way the app makes one: session row, then the host's seat. */
  async function table(host, expectedPlayers = 3) {
    codeNumber += 1
    const code = `TB${String(codeNumber).padStart(4, '0')}`
    const [session] = await as(
      host,
      `insert into public.game_sessions (created_by, expected_player_count, join_code)
       values ($1, $2, $3) returning id, join_code`,
      [host.id, expectedPlayers, code]
    )
    await as(
      host,
      'insert into public.session_players (session_id, user_id) values ($1, $2) returning id',
      [session.id, host.id]
    )
    return { id: session.id, code: session.join_code }
  }

  async function rpc(who, call, params = [], headers = {}) {
    const [row] = await as(who, `select public.${call} as result`, params, headers)
    return row.result
  }

  const sit = (who, code, name = null, headers) =>
    rpc(who, 'seat_me_at_table($1, $2)', [code, name], headers)

  /** First save, with the columns buildScoreCommitPayload sends. */
  function save(who, sessionId, total, extra = {}) {
    const row = {
      session_id: sessionId,
      owner_user_id: who.id,
      scored_by_user_id: who.id,
      duke_slug: 'waybright_the_wise',
      inputs: JSON.stringify({ vp: total }),
      score_total: total,
      confirmed_revision: 1,
      ...extra,
    }
    const columns = Object.keys(row)
    return as(
      who,
      `insert into public.session_scores (${columns.join(', ')})
       values (${columns.map((_, index) => `$${index + 1}`).join(', ')}) returning id`,
      Object.values(row)
    )
  }

  return {
    db,
    as,
    person,
    table,
    rpc,
    sit,
    save,
    apply: (name) => applyMigration(name, inTransaction),
    applySql: inTransaction,
    close: () => db.close(),
  }
}
