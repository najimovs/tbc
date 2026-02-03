import { test, describe, mock } from "node:test"
import { strict as assert } from "node:assert"

// Mock global fetch for browser environment simulation
global.fetch = mock.fn()

// Import browser module after setting up mock
const TBC = await import( "../src/browser/index.js" )

describe( "TBC Browser Tests", () => {

	function createMockTBCFile() {

		// Create a mock TBC file structure in memory
		const MAGIC = "TBC2D"
		const HEADER_SIZE = 64
		const payloadCapacity = 16
		const minX = 10
		const minY = 10
		const maxX = 12
		const maxY = 12
		const width = 3
		const height = 3
		const tileCount = 9

		const header = new Uint8Array( HEADER_SIZE )
		let offset = 0

		// Write magic
		for ( let i = 0; i < MAGIC.length; i++ ) {

			header[ offset++ ] = MAGIC.charCodeAt( i )
		}

		// Write payloadCapacity (uint32LE)
		header[ offset++ ] = payloadCapacity & 0xFF
		header[ offset++ ] = ( payloadCapacity >> 8 ) & 0xFF
		header[ offset++ ] = ( payloadCapacity >> 16 ) & 0xFF
		header[ offset++ ] = ( payloadCapacity >> 24 ) & 0xFF

		// Write bounds (int32LE)
		const writeInt32LE = ( value, offset ) => {

			header[ offset ] = value & 0xFF
			header[ offset + 1 ] = ( value >> 8 ) & 0xFF
			header[ offset + 2 ] = ( value >> 16 ) & 0xFF
			header[ offset + 3 ] = ( value >> 24 ) & 0xFF
		}

		writeInt32LE( minX, 9 )
		writeInt32LE( minY, 13 )
		writeInt32LE( maxX, 17 )
		writeInt32LE( maxY, 21 )

		// Length table (all zeros initially)
		const lengthTable = new Uint8Array( tileCount * 2 )

		// Set tile (11,11) to have 5 bytes
		const tileIndex = ( 11 - minY ) * width + ( 11 - minX )
		lengthTable[ tileIndex * 2 ] = 5 // length = 5 (uint16LE)
		lengthTable[ tileIndex * 2 + 1 ] = 0

		// Payload data
		const payloadData = new Uint8Array( tileCount * payloadCapacity )
		const tileOffset = tileIndex * payloadCapacity
		const testData = new TextEncoder().encode( "Hello" )
		payloadData.set( testData, tileOffset )

		return {
			header,
			lengthTable,
			payloadData,
			fullFile: new Uint8Array( [ ...header, ...lengthTable, ...payloadData ] ),
		}
	}

	test( "readHeader from mocked fetch", async () => {

		const mockFile = createMockTBCFile()

		fetch.mock.mockImplementationOnce( () => Promise.resolve( {
			ok: true,
			status: 206,
			arrayBuffer: () => Promise.resolve( mockFile.header.buffer ),
		} ) )

		const header = await TBC.readHeader( "https://example.com/test.tbc" )

		assert.equal( header.payloadCapacity, 16 )
		assert.equal( header.minX, 10 )
		assert.equal( header.minY, 10 )
		assert.equal( header.maxX, 12 )
		assert.equal( header.maxY, 12 )
		assert.equal( header.width, 3 )
		assert.equal( header.height, 3 )
		// Check fetch was called with correct range
		const fetchCall = fetch.mock.calls[0]
		assert.equal( fetchCall.arguments[ 0 ], "https://example.com/test.tbc" )
		assert.equal( fetchCall.arguments[ 1 ].headers.Range, "bytes=0-63" )
	} )

	test( "inBounds function", () => {

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
		}

		assert.equal( TBC.inBounds( header, 10, 10 ), true )
		assert.equal( TBC.inBounds( header, 12, 12 ), true )
		assert.equal( TBC.inBounds( header, 11, 11 ), true )
		assert.equal( TBC.inBounds( header, 9, 10 ), false )
		assert.equal( TBC.inBounds( header, 13, 10 ), false )
		assert.equal( TBC.inBounds( header, 10, 9 ), false )
		assert.equal( TBC.inBounds( header, 10, 13 ), false )
	} )

	test( "hasData with mocked fetch", async () => {

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
			lengthTableOffset: 64,
		}

		// Mock response for tile (11,11) - has data (length = 5)
		fetch.mock.mockImplementationOnce( () => Promise.resolve( {
			ok: true,
			status: 206,
			arrayBuffer: () => Promise.resolve( new Uint8Array( [ 5, 0 ] ).buffer ),
		} ) )

		const hasData = await TBC.hasData( "https://example.com/test.tbc", header, 11, 11 )
		assert.equal( hasData, true )

		// Mock response for empty tile (length = 0)
		fetch.mock.mockImplementationOnce( () => Promise.resolve( {
			ok: true,
			status: 206,
			arrayBuffer: () => Promise.resolve( new Uint8Array( [ 0, 0 ] ).buffer ),
		} ) )

		const hasNoData = await TBC.hasData( "https://example.com/test.tbc", header, 10, 10 )
		assert.equal( hasNoData, false )
	} )

	test( "read tile data", async () => {

		// Reset mock
		fetch.mock.resetCalls()

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
			lengthTableOffset: 64,
			payloadOffset: 64 + 9 * 2,
			payloadCapacity: 16,
		}

		// Mock implementation for both length and payload requests
		fetch.mock.mockImplementation( ( url, options ) => {

			const range = options.headers.Range

			// Length table request for tile (11,11) - index 4, offset 64 + 4*2 = 72
			if ( range.includes( "bytes=72-73" ) ) {

				return Promise.resolve( {
					ok: true,
					status: 206,
					arrayBuffer: () => Promise.resolve( new Uint8Array( [ 5, 0 ] ).buffer ),
				} )
			}

			// Payload request for tile (11,11) - payload offset 64+9*2+4*16 = 82+64 = 146
			if ( range.includes( "bytes=146-150" ) ) {

				const testData = new TextEncoder().encode( "Hello" )
				return Promise.resolve( {
					ok: true,
					status: 206,
					arrayBuffer: () => Promise.resolve( testData.buffer ),
				} )
			}

			throw new Error( `Unexpected range: ${ range }` )
		} )

		const result = await TBC.read( "https://example.com/test.tbc", header, 11, 11 )

		assert( result instanceof Uint8Array )

		assert.equal( new TextDecoder().decode( result ), "Hello" )
	} )

	test( "read empty tile returns null", async () => {

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
			lengthTableOffset: 64,
		}

		// Mock response for empty tile (length = 0)
		fetch.mock.mockImplementationOnce( () => Promise.resolve( {
			ok: true,
			status: 206,
			arrayBuffer: () => Promise.resolve( new Uint8Array( [ 0, 0 ] ).buffer ),
		} ) )

		const result = await TBC.read( "https://example.com/test.tbc", header, 10, 10 )
		assert.equal( result, null )
	} )

	test( "read out of bounds returns null", async () => {

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
		}

		const result = await TBC.read( "https://example.com/test.tbc", header, 5, 5 )

		assert.equal( result, null )
	} )

	test( "readMany multiple tiles", async () => {

		// Reset mock
		fetch.mock.resetCalls()

		const header = {
			minX: 10, minY: 10,
			maxX: 12, maxY: 12,
			width: 3, height: 3,
			lengthTableOffset: 64,
			payloadOffset: 64 + 9 * 2,
			payloadCapacity: 16,
		}

		// Setup mock to handle all fetch calls
		fetch.mock.mockImplementation( ( url, options ) => {

			const range = options.headers.Range

			// Length table requests
			if ( range.includes( "bytes=64-65" ) ) { // tile (10,10)

				return Promise.resolve( {
					ok: true, status: 206,
					arrayBuffer: () => Promise.resolve( new Uint8Array( [ 1, 0 ] ).buffer ),
				} )
			}

			if ( range.includes( "bytes=66-67" ) ) { // tile (11,10)

				return Promise.resolve( {
					ok: true, status: 206,
					arrayBuffer: () => Promise.resolve( new Uint8Array( [ 0, 0 ] ).buffer ),
				} )
			}

			if ( range.includes( "bytes=68-69" ) ) { // tile (12,10)

				return Promise.resolve( {
					ok: true, status: 206,
					arrayBuffer: () => Promise.resolve( new Uint8Array( [ 1, 0 ] ).buffer ),
				} )
			}

			// Payload requests
			if ( range.includes( "bytes=82-82" ) ) { // tile (10,10) payload

				return Promise.resolve( {
					ok: true, status: 206,
					arrayBuffer: () => Promise.resolve( new TextEncoder().encode( "A" ).buffer ),
				} )
			}

			if ( range.includes( "bytes=114-114" ) ) { // tile (12,10) payload

				return Promise.resolve( {
					ok: true, status: 206,
					arrayBuffer: () => Promise.resolve( new TextEncoder().encode( "B" ).buffer ),
				} )
			}

			throw new Error( `Unexpected range: ${ range }` )
		} )

		const tiles = [
			{ x: 10, y: 10 },
			{ x: 11, y: 10 },
			{ x: 12, y: 10 },
		]

		const results = await TBC.readMany( "https://example.com/test.tbc", header, tiles )

		assert.equal( results.length, 3 )
		assert.equal( results[ 0 ].x, 10 )
		assert.equal( results[ 0 ].y, 10 )
		assert.equal( new TextDecoder().decode( results[ 0 ].payload), "A" )
		assert.equal( results[ 1 ].payload, null ) // empty tile
		assert.equal( results[ 2 ].x, 12 )
		assert.equal( new TextDecoder().decode( results[ 2 ].payload ), "B" )
	} )
} )
