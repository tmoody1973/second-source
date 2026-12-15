// One number per cap. The prompts quote these and the stream check enforces them (decisions 014, 015).
export const FIRST_ANSWER_MAX_NEW_NODES = 12;
export const TAP_MAX_NEW_NODES = 6;

export const MAX_NEW_NODES_RULE = `At most ${FIRST_ANSWER_MAX_NEW_NODES} new nodes per reply`;
export const MAX_TAP_NODES_RULE = `at most ${TAP_MAX_NEW_NODES} new nodes`;
