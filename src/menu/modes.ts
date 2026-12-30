import type { GameMode } from '../modes/session'

/** The modes as the menus and the loading screen name them. */
export const MODES: Array<{ id: GameMode; name: string; summary: string }> = [
  { id: 'roam', name: 'Free roam', summary: 'Fight the map\'s guards. You come back after dying.' },
  { id: 'tdm', name: 'Team deathmatch', summary: 'You against a squad of bots. One life per round.' },
  { id: 'defend', name: 'Defend', summary: 'Hold the point while waves of bots try to take it.' },
  { id: 'cs', name: 'Bomb defusal', summary: 'Counter-Strike rules: buy guns, plant or defuse the bomb at A or B. 5v5, 30 rounds.' },
  { id: 'battleground', name: 'Battleground', summary: 'Find weapons and be the last one alive.' },
  { id: 'training', name: 'Training', summary: 'Try every gun on targets. Nobody shoots back.' },
]

export const mapPicture = (id: string) => `./assets/maps/previews/${id}.webp`
