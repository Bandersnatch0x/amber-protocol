import { router } from './trpc';
import { sessionRouter } from './routers/session';
import { routeRouter } from './routers/route';
import { sessionControlRouter } from './routers/session-control';
import { gateRouter } from './routers/gate';
import { transcriptRouter } from './routers/transcript';
import { lifecycleRouter } from './routers/lifecycle';
import { continuityRouter } from './routers/continuity';
import { knowledgeRouter } from './routers/knowledge';
import { suggestionsRouter } from './routers/suggestions';
import { catalogRouter } from './routers/catalog';

export const appRouter = router({
  session: sessionRouter,
  route: routeRouter,
  sessionControl: sessionControlRouter,
  gate: gateRouter,
  transcript: transcriptRouter,
  lifecycle: lifecycleRouter,
  continuity: continuityRouter,
  knowledge: knowledgeRouter,
  suggestions: suggestionsRouter,
  catalog: catalogRouter,
});

export type AppRouter = typeof appRouter;
