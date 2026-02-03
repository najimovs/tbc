// Tile Binary Container — Browser Reader (Range-based)

const MAGIC = "TBC2D"
const HEADER_SIZE = 64
const LENGTH_ENTRY_SIZE = 2 // uint16

// --------------------------------------------------
// PUBLIC API
// --------------------------------------------------

export async function readHeader( url, options = {} ) {

	const buf = await fetchRange(
		url,
		0,
		HEADER_SIZE,
		options
	)

	if ( readString( buf, 0, 5 ) !== MAGIC ) {

		throw new Error( "Invalid TBC file" )
	}

	const payloadCapacity = readUint32LE( buf, 5 )

	const minX = readInt32LE( buf, 9 )
	const minY = readInt32LE( buf, 13 )
	const maxX = readInt32LE( buf, 17 )
	const maxY = readInt32LE( buf, 21 )

	const width  = maxX - minX + 1
	const height = maxY - minY + 1
	const tileCount = width * height

	const lengthTableOffset = HEADER_SIZE
	const payloadOffset = HEADER_SIZE + tileCount * LENGTH_ENTRY_SIZE

	return {
		payloadCapacity,
		minX, minY,
		maxX, maxY,
		width, height,
		tileCount,
		lengthTableOffset,
		payloadOffset
	}
}

export function inBounds( header, x, y ) {

	return (
		x >= header.minX &&
		x <= header.maxX &&
		y >= header.minY &&
		y <= header.maxY
	)
}

export async function hasData(
	url,
	header,
	x,
	y,
	options = {}
) {

	if ( !inBounds( header, x, y ) ) {

		return false
	}

	const index = tileIndex( header, x, y )
	const off = header.lengthTableOffset + index * 2

	const buf = await fetchRange(
		url,
		off,
		off + 2,
		options
	)

	return readUint16LE( buf, 0 ) > 0
}

export async function read(
	url,
	header,
	x,
	y,
	options = {}
) {

	if ( !inBounds( header, x, y ) ) {

		return null
	}

	const index = tileIndex( header, x, y )

	const lenOff = header.lengthTableOffset + index * 2
	const lenBuf = await fetchRange(
		url,
		lenOff,
		lenOff + 2,
		options
	)

	const length = readUint16LE( lenBuf, 0 )

	if ( length === 0 ) {

		return null
	}

	const payloadOff =
		header.payloadOffset +
		index * header.payloadCapacity

	return fetchRange(
		url,
		payloadOff,
		payloadOff + length,
		options
	)
}

export async function readMany(
	url,
	header,
	tiles,
	options = {}
) {

	return Promise.all(
		tiles.map( t =>
			read( url, header, t.x, t.y, options )
				.then( payload => ( {
					x: t.x,
					y: t.y,
					payload,
				} ) )
		)
	)
}

// --------------------------------------------------
// INTERNAL
// --------------------------------------------------

function tileIndex( header, x, y ) {

	return (
		( y - header.minY ) * header.width +
		( x - header.minX )
	)
}

async function fetchRange(
	url,
	from,
	to,
	options
) {

	const res = await fetch( url, {
		headers: {
			Range: `bytes=${ from }-${ to - 1 }`,
			...( options.headers || {} )
		},
	} )

	if ( !res.ok && res.status !== 206 && res.status !== 304 ) {

		throw new Error( `Range failed: ${ res.status }` )
	}

	return new Uint8Array( await res.arrayBuffer() )
}

// --------------------------------------------------
// BINARY READERS
// --------------------------------------------------

function readString( b, o, n ) {

	return String.fromCharCode( ...b.slice( o, o + n ) )
}

function readUint16LE( b, o ) {

	return b[ o ] | ( b[ o + 1 ] << 8 )
}

function readUint32LE( b, o ) {

	return (
		b[ o ] |
		( b[ o + 1 ] << 8 ) |
		( b[ o + 2 ] << 16 ) |
		( b[ o + 3 ] << 24 )
	)
}

function readInt32LE( b, o ) {

	return (
		b[ o ] |
		( b[ o + 1 ] << 8 ) |
		( b[ o + 2 ] << 16 ) |
		( b[ o + 3 ] << 24 )
	)
}
