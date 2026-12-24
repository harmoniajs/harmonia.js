export interface Player {
  name: string;
  coins: number;
}

export declare const players: Player[];
export declare function findPlayers(): Promise<Player[]>;
export declare function searchGames(
  search: string,
  page: number,
): Promise<{ games: { name: string }[]; totalPages: number }>;
