import { lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { event, Events } from "harmonia.js/http";
import { users } from "./schema";

export default event({
  type: Events.ApplicationAuthorized,
  async run({ data, timestamp, env }) {
    const db = drizzle(env.DB);
    const { id, username } = data.user;
    const authorizedAt = Date.parse(timestamp);

    await db
      .insert(users)
      .values({ id, username, authorizedAt })
      .onConflictDoUpdate({
        target: users.id,
        set: { username, authorizedAt },
        setWhere: lt(users.authorizedAt, authorizedAt),
      });
  },
});
