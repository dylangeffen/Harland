# Robot Combat Game

A 3D action game where you play as a giant robot defending against waves of soldiers in a procedurally generated city.

## Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

Then open http://localhost:5173 in your browser.

## How to Play

### Controls
| Key | Action |
|-----|--------|
| **WASD** | Move robot |
| **Shift** | Sprint (hold) |
| **Space** | Jump |
| **Mouse** | Look around |
| **Left Click** | Punch attack |
| **Right Click** | Shockwave AOE (has cooldown) |
| **E** | Grab/Throw nearby car |

### Tips
- Click the game to lock your mouse cursor for camera control
- The shockwave attack has a 5-second cooldown but deals massive damage in a large area
- Grab cars with E and throw them at groups of soldiers for efficient kills
- Sprint to dodge incoming fire, but remember you're a heavy robot
- Keep moving - soldiers will swarm your position

### Objective
Survive 5 waves of increasingly difficult soldier attacks. Each wave spawns more soldiers than the last.

## What's Implemented

### Core Features
- [x] **Robot Player**
  - Heavy movement with sprint
  - Jump with physics/gravity
  - Punch attack with animation
  - Shockwave AOE attack with cooldown
  - Grab and throw objects
  - HP system with damage

- [x] **Enemies (Soldiers)**
  - Wave-based spawning system
  - Pathfinding toward player (simple steering)
  - Separation behavior (don't stack)
  - Shooting with projectiles
  - Death animation (fade/sink)

- [x] **Combat System**
  - Melee punch with hitbox
  - Radial shockwave damage
  - Projectile collision detection
  - Throwable objects that damage enemies
  - Knockback effects

- [x] **City Environment**
  - Procedural buildings with windows
  - Road network with lanes
  - Streetlights
  - Grabbable/throwable cars
  - Collision detection with buildings

- [x] **Camera**
  - Third-person follow camera
  - Mouse-controlled rotation
  - Building collision avoidance
  - Smooth interpolation

- [x] **UI**
  - HP bar with color states
  - Wave counter with enemy count
  - Shockwave cooldown indicator
  - Control hints
  - Win/Lose overlay with restart

- [x] **Audio**
  - WebAudio synthesized sounds
  - Punch, shockwave, jump effects
  - Shooting sounds
  - Damage feedback
  - Win/Lose jingles

### Technical Details
- THREE.js for 3D rendering
- Vite for bundling
- TypeScript for type safety
- 60fps target with delta time
- Shadow mapping enabled
- Fog for atmosphere
- Simple collision system (sphere/box approximations)

## Project Structure

```
robot-combat-game/
├── index.html          # Entry HTML
├── package.json        # Dependencies
├── tsconfig.json       # TypeScript config
├── vite.config.ts      # Vite config
├── README.md           # This file
└── src/
    ├── main.ts         # All game logic
    └── style.css       # UI styles
```

## Architecture

The game uses a simple entity-component pattern:
- `Robot` - Player character with input handling
- `Soldier` - Enemy AI with steering behavior
- `Projectile` - Bullets fired by soldiers
- `Car` - Grabbable/throwable objects
- `City` - Procedural environment generator
- `Game` - Main game loop and systems

Each entity implements `update(dt)` for frame updates and `isAlive()` for cleanup.

## Performance Notes

- Buildings use shared materials
- Projectiles/soldiers cleaned up when dead
- Shadow map resolution balanced for quality/performance
- Delta time capped to prevent physics explosions
- Pixel ratio capped at 2x for high-DPI displays

## License

MIT
