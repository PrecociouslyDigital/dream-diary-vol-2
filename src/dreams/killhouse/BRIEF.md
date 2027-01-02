# Killhouse

It ends when the player fires, gets tackled, or enters the third-to-last room.

## The dream

An infinite plywood killhouse with no targets. The dreamer was still clearing each and every room, with a semi-automatic pistol. They think it was a Glock.

There is no shot for this dream. The player lands in a very long line of rooms with open doorways.

- If they go through a doorway without having looked at both the immediate left and right of it, something tackles them. They fall away from the side they missed, and turn to face it. The dream cuts out before they can see what it was.
- The third-to-last room ends the dream, so nobody finds out that the maze has an end.
- The turns are random.

## The pistol

The dreamer approved these states before it was built.

- It floats in the world like the ones in Receiver, and behaves like one in Escape from Tarkov. A wall pushes the muzzle up.
- Left click fires. The dream ends a quarter of a second later, which is long enough to see the flash and the impact.
- Right click aims, unless a wall is in the way.
- R takes the magazine out to look at, and puts it back. The pistol is held up and to the left meanwhile, from the dreamer's sketch.
- Alt+R is a press check, as in Tarkov. It also works with the magazine out.
- The round in the chamber still fires with the magazine out.
- There is no reloading, and no racking the slide.

It should work in other dreams too, so it lives in `src/engine/pistol`. It only reports that it fired, and the dream decides what that means.

## In the game

Claude chose these. The dreamer has not said anything about them yet.

- Looking at a side counts once the spot where someone would stand is near the middle of the view. The player can do it from outside, or stop in the doorway and look both ways.
- Rooms the player has been through stay safe.
- Being tackled knocks the pistol out of their hands.
- There are 30 rooms.
- Each room has one caged work lamp. Some walls have bare studs on one side.
- The only sounds are ventilation, footsteps and the pistol.
