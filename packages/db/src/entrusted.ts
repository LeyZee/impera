import { sql, type SQL } from 'drizzle-orm';

/**
 * Whether the agent has a fan (ADR 0209), for the screens that list many: the rule of the fans' module
 * (`domain/audience.ts`) in one condition, `fan` being an alias of `fans`. No choice kept: nobody.
 */
export function agentHas(fan: SQL): SQL {
  const inList = (more: SQL): SQL => sql`exists (
    select 1 from fan_list_members flm join fan_lists fl on fl.id = flm.list_id and fl.gone_at is null
     where flm.platform_account_id = ${fan}.platform_account_id and flm.platform_fan_id = ${fan}.platform_fan_id
       and flm.creator_id = ${fan}.creator_id ${more})`;
  // « Dans aucune liste » is known only once the lists are.
  const listsRead = sql`exists (
    select 1 from fan_list_reads flr
     where flr.platform_account_id = ${fan}.platform_account_id and flr.creator_id = ${fan}.creator_id
       and flr.read_at is not null)`;
  return sql`exists (
    select 1 from agent_audiences aa
     where aa.creator_id = ${fan}.creator_id
       and not exists (select 1 from agent_audience_exclusions ax where ax.fan_id = ${fan}.id)
       and (not aa.starters_only or exists (
         select 1 from agent_audience_starters ast
          where ast.creator_id = ${fan}.creator_id and ast.platform_account_id = ${fan}.platform_account_id
            and ast.platform_fan_id = ${fan}.platform_fan_id))
       and (aa.everyone or ${inList(sql`and fl.entrusted`)} or (aa.no_list and ${listsRead} and not ${inList(sql``)})))`;
}

/**
 * A conversation's state as the screens say it: a message the agent will not answer waits for a person, never
 * « Lyah prépare ». `conversation` and its fan are columns of the query around it.
 */
export const shownState = (state: SQL, fanId: SQL): SQL<string> => sql<string>`(case
  when ${state} = 'pending' and not exists (
    select 1 from fans entrusted_fan where entrusted_fan.id = ${fanId} and ${agentHas(sql`entrusted_fan`)})
  then 'idle' else ${state} end)`;
