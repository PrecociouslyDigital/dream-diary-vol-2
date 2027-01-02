import { walkingActions, type Action } from './actions.ts'
import type { AnyScene, DreamScene } from './dream.ts'
import { STROLL } from './player.ts'

/** A scene where the player can do these things. It won't compile if the scene asks about anything else. */
export const sceneWith = <const A extends Action>(actions: readonly [A, ...A[]], scene: Omit<DreamScene<NoInfer<A>>, 'actions'>): DreamScene<A> => ({ ...scene, actions })

/** Everything the player can do in a scene. */
export const actionsIn = ({ gait = STROLL, actions = [] }: AnyScene): Action[] => [...walkingActions(gait), ...actions, 'pause']
