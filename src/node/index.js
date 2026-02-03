// Tile Binary Container (NodeJS)

import fs from "fs"

// =====================================================
// CONSTANTS
// =====================================================

const MAGIC = "TBC2D"
const HEADER_SIZE = 64
const UINT16 = 2

// =====================================================
// HEADER LAYOUT (FIXED 64 BYTES)
//
// 0  - 4  : MAGIC "TBC2D"
// 5  - 8  : payloadCapacity (uint32)
// 9  - 12 : minX (int32)
// 13 - 16 : minY (int32)
// 17 - 20 : maxX (int32)
// 21 - 24 : maxY (int32)
// 25 - 28 : width  (uint32)
// 29 - 32 : height (uint32)
// 33 - 36 : lengthTableOffset (uint32)
// 37 - 40 : payloadOffset (uint32)
// 41 - 63 : padding (0)
// =====================================================

// =====================================================
// CREATE
// =====================================================

export function create(
	filename,
	payloadCapacity,
	minX,
	minY,
	maxX,
	maxY
) {

	if ( payloadCapacity <= 0 ) {

		throw new Error( "payloadCapacity must be > 0" )
	}

	const width = maxX - minX + 1
	const height = maxY - minY + 1

	if ( width <= 0 || height <= 0 ) {

		throw new Error( "Invalid bounds" )
	}

	const tileCount = width * height

	const lengthTableSize = tileCount * UINT16
	const payloadSize = tileCount * payloadCapacity

	const lengthTableOffset = HEADER_SIZE
	const payloadOffset = lengthTableOffset + lengthTableSize

	const fd = fs.openSync( filename, "w" )
	const header = Buffer.alloc( HEADER_SIZE )

	header.write( MAGIC, 0 )
	header.writeUInt32LE( payloadCapacity, 5 )
	header.writeInt32LE( minX, 9 )
	header.writeInt32LE( minY, 13 )
	header.writeInt32LE( maxX, 17 )
	header.writeInt32LE( maxY, 21 )
	header.writeUInt32LE( width, 25 )
	header.writeUInt32LE( height, 29 )
	header.writeUInt32LE( lengthTableOffset, 33 )
	header.writeUInt32LE( payloadOffset, 37 )

	fs.writeSync( fd, header )
	fs.writeSync( fd, Buffer.alloc( lengthTableSize ) )
	fs.writeSync( fd, Buffer.alloc( payloadSize ) )

	fs.closeSync( fd )
}


// =====================================================
// HEADER READ
// =====================================================

export function readHeader( filename ) {

	const fd = fs.openSync( filename, "r" )
	const buf = Buffer.alloc( HEADER_SIZE )

	fs.readSync( fd, buf, 0, HEADER_SIZE, 0 )
	fs.closeSync( fd )

	if ( buf.toString( "ascii", 0, 5 ) !== MAGIC ) {

		throw new Error( "Not a TBC file" )
	}

	return {
		payloadCapacity: buf.readUInt32LE( 5 ),
		minX: buf.readInt32LE( 9 ),
		minY: buf.readInt32LE( 13 ),
		maxX: buf.readInt32LE( 17 ),
		maxY: buf.readInt32LE( 21 ),
		width: buf.readUInt32LE( 25 ),
		height: buf.readUInt32LE( 29 ),
		lengthTableOffset: buf.readUInt32LE( 33 ),
		payloadOffset: buf.readUInt32LE( 37 ),
	}
}

// =====================================================
// HELPERS
// =====================================================

function tileIndex( h, x, y ) {

	return ( y - h.minY ) * h.width + ( x - h.minX )
}

export function inBounds( header, x, y ) {

	return (
		x >= header.minX &&
		x <= header.maxX &&
		y >= header.minY &&
		y <= header.maxY
	)
}

// =====================================================
// DATA EXISTENCE
// =====================================================

export function hasData( filename, header, x, y ) {

	if (
		x < header.minX || x > header.maxX ||
		y < header.minY || y > header.maxY
	) {

		return false
	}

	const idx = tileIndex( header, x, y )
	const fd = fs.openSync( filename, "r" )
	const buf = Buffer.alloc( UINT16 )

	fs.readSync(
		fd,
		buf,
		0,
		UINT16,
		header.lengthTableOffset + idx * UINT16
	)

	fs.closeSync( fd )

	return buf.readUInt16LE( 0 ) > 0
}

// =====================================================
// READ PAYLOAD
// =====================================================

export function read( filename, header, x, y ) {

	if (
		x < header.minX || x > header.maxX ||
		y < header.minY || y > header.maxY
	) {

		return null
	}

	const idx = tileIndex( header, x, y )
	const fd = fs.openSync( filename, "r" )
	const lenBuf = Buffer.alloc( UINT16 )

	fs.readSync(
		fd,
		lenBuf,
		0,
		UINT16,
		header.lengthTableOffset + idx * UINT16
	)

	const length = lenBuf.readUInt16LE( 0 )

	if ( length === 0 ) {

		fs.closeSync( fd )
		return null
	}

	const payload = Buffer.alloc( length )
	const offset = header.payloadOffset + idx * header.payloadCapacity

	fs.readSync( fd, payload, 0, length, offset )
	fs.closeSync( fd )

	return payload
}

export function readMany( filename, header, tiles ) {

	return tiles.map( tile => ( {
		x: tile.x,
		y: tile.y,
		payload: read( filename, header, tile.x, tile.y )
	} ) )
}

// =====================================================
// CLEAR OPERATIONS
// =====================================================

export function clearTile( filename, x, y ) {

	const h = readHeader( filename )

	if (
		x < h.minX || x > h.maxX ||
		y < h.minY || y > h.maxY
	) {

		throw new Error( "Out of bounds" )
	}

	const idx = tileIndex( h, x, y )
	const fd = fs.openSync( filename, "r+" )
	const zero = Buffer.alloc( UINT16 )

	fs.writeSync(
		fd,
		zero,
		0,
		UINT16,
		h.lengthTableOffset + idx * UINT16
	)

	fs.closeSync( fd )
}

export function clearAll( filename ) {

	const h = readHeader( filename )
	const tileCount = h.width * h.height
	const size = tileCount * UINT16

	const fd = fs.openSync( filename, "r+" )
	fs.writeSync(
		fd,
		Buffer.alloc( size ),
		0,
		size,
		h.lengthTableOffset
	)
	fs.closeSync( fd )
}

// =====================================================
// WRITER
// =====================================================

export function getWriter( filename ) {

	const h = readHeader( filename )
	const fd = fs.openSync( filename, "r+" )

	return {
		write( x, y, buffer ) {

			if (
				x < h.minX || x > h.maxX ||
				y < h.minY || y > h.maxY
			) {

				throw new Error( "Out of bounds" )
			}

			if ( buffer.length > h.payloadCapacity ) {

				throw new Error( "Payload too large" )
			}

			const idx = tileIndex( h, x, y )

			const lenBuf = Buffer.alloc( UINT16 )
			lenBuf.writeUInt16LE( buffer.length, 0 )

			fs.writeSync(
				fd,
				lenBuf,
				0,
				UINT16,
				h.lengthTableOffset + idx * UINT16
			)

			const offset = h.payloadOffset + idx * h.payloadCapacity

			fs.writeSync( fd, buffer, 0, buffer.length, offset )
		},

		clear( x, y ) {

			if (
				x < h.minX || x > h.maxX ||
				y < h.minY || y > h.maxY
			) {

				throw new Error( "Out of bounds" )
			}

			const idx = tileIndex( h, x, y )
			const zero = Buffer.alloc( UINT16 )

			fs.writeSync(
				fd,
				zero,
				0,
				UINT16,
				h.lengthTableOffset + idx * UINT16
			)
		},

		close() {

			fs.closeSync( fd )
		}
	}
}

// =====================================================
// ONE-SHOT WRITE
// =====================================================

export function write( filename, x, y, buffer ) {

	const writer = getWriter( filename )

	writer.write( x, y, buffer )
	writer.close()
}
