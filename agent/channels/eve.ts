// Who may call the agent's routes. On Vercel these routes go straight to the agent, so proxy.ts does not see them: this is the guard.
import { localDev } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";
import { internalToken } from "../../lib/ask/internal-token";

export default eveChannel({ auth: [internalToken(), localDev()] });
