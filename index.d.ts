// TBC - Tiled Binary Container Type Definitions

export interface TBCHeader {
	payloadCapacity: number;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	height: number;
	tileCount: number;
	lengthTableOffset: number;
	payloadOffset: number;
}

export interface TileRequest {
	x: number;
	y: number;
}

export interface TileResult extends TileRequest {
	payload: Uint8Array | null;
}

export interface TBCWriter {
	write( x: number, y: number, buffer: Buffer ): void;
	clear( x: number, y: number ): void;
	close(): void;
}

// Browser Environment (async, HTTP Range-based)
declare module "tbc" {

	// Browser exports - all async
	export function readHeader( url: string, options?: RequestInit ): Promise<TBCHeader>;
	export function inBounds( header: TBCHeader, x: number, y: number ): boolean;
	export function hasData( url: string, header: TBCHeader, x: number, y: number, options?: RequestInit ): Promise<boolean>;
	export function read( url: string, header: TBCHeader, x: number, y: number, options?: RequestInit ): Promise<Uint8Array | null>;
	export function readMany( url: string, header: TBCHeader, tiles: TileRequest[], options?: RequestInit ): Promise<TileResult[]>;
}

// Node Environment (sync, filesystem-based) - NOW CONSISTENT WITH BROWSER
declare module "tbc" {

	// Node exports - consistent signatures with browser (sync)
	export function readHeader( filename: string ): TBCHeader;
	export function inBounds( header: TBCHeader, x: number, y: number ): boolean;
	export function hasData( filename: string, header: TBCHeader, x: number, y: number ): boolean;
	export function read( filename: string, header: TBCHeader, x: number, y: number ): Buffer | null;
	export function readMany( filename: string, header: TBCHeader, tiles: TileRequest[] ): TileResult[];

	// Node-only write operations
	export function create(
		filename: string,
		payloadCapacity: number,
		minX: number,
		minY: number,
		maxX: number,
		maxY: number
	): void;

	export function write( filename: string, x: number, y: number, buffer: Buffer ): void;
	export function clearTile( filename: string, x: number, y: number ): void;
	export function clearAll( filename: string ): void;
	export function getWriter( filename: string ): TBCWriter;
}
