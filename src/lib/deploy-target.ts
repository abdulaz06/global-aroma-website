/**
 * The deploy target for pages and components. One definition shared with
 * astro.config.mjs and the build integration (integrations/targets.mjs).
 */
import { parseTarget, targetFlags } from '../../integrations/targets.mjs';

export const DEPLOY = targetFlags(parseTarget(import.meta.env.PUBLIC_DEPLOY_TARGET));
