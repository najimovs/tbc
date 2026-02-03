import { test, describe } from "node:test"
import { strict as assert } from "node:assert"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { unlinkSync } from "node:fs"
import * as TBC from "../src/node/index.js"

describe( "TBC Node.js Tests", () => {

	const testFile = join( tmpdir(), "test.tbc" )

	// Clean up before each test
	function cleanup() {

		try {

			unlinkSync( testFile )
		}
		catch {}
	}

	test( "create TBC file", () => {

		cleanup()

		TBC.create( testFile, 16, 10, 10, 12, 12 )

		// File should exist and header should be readable
		const header = TBC.readHeader( testFile )
		assert.equal( header.payloadCapacity, 16 )
		assert.equal( header.minX, 10 )
		assert.equal( header.minY, 10 )
		assert.equal( header.maxX, 12 )
		assert.equal( header.maxY, 12 )
		assert.equal( header.width, 3 )
		assert.equal( header.height, 3 )
	} )

	test( "write and read single tile", () => {

		cleanup()

		TBC.create( testFile, 32, 0, 0, 5, 5 )
		const header = TBC.readHeader( testFile )

		const payload = Buffer.from( "Hello TBC!" )
		TBC.write( testFile, 2, 3, payload )

		// Test hasData
		assert.equal( TBC.hasData( testFile, header, 2, 3 ), true )
		assert.equal( TBC.hasData( testFile, header, 1, 1 ), false )

		// Test read
		const result = TBC.read( testFile, header, 2, 3 )
		assert( Buffer.isBuffer( result ) )

		assert.equal( result.toString(), "Hello TBC!" )

		// Test empty tile
		const empty = TBC.read( testFile, header, 1, 1 )
		assert.equal( empty, null )
	} )

	test( "inBounds check", () => {

		cleanup()

		TBC.create( testFile, 16, 10, 20, 15, 25 )
		const header = TBC.readHeader( testFile )

		assert.equal( TBC.inBounds( header, 10, 20 ), true )
		assert.equal( TBC.inBounds( header, 15, 25 ), true )
		assert.equal( TBC.inBounds( header, 12, 22 ), true )
		assert.equal( TBC.inBounds( header, 9, 20 ), false )
		assert.equal( TBC.inBounds( header, 16, 20 ), false )
		assert.equal( TBC.inBounds( header, 10, 19 ), false )
		assert.equal( TBC.inBounds( header, 10, 26 ), false )
	} )

	test( "readMany multiple tiles", () => {

		cleanup()

		TBC.create( testFile, 16, 0, 0, 2, 2 )
		const header = TBC.readHeader( testFile )

		// Write some tiles
		TBC.write( testFile, 0, 0, Buffer.from( "A" ) )
		TBC.write( testFile, 1, 1, Buffer.from( "B" ) )
		TBC.write( testFile, 2, 2, Buffer.from( "C" ) )

		// Read multiple
		const tiles = [
			{ x: 0, y: 0 },
			{ x: 1, y: 1 },
			{ x: 2, y: 2 },
			{ x: 0, y: 1 }, // empty
		]

		const results = TBC.readMany( testFile, header, tiles )

		assert.equal( results.length, 4 )
		assert.equal( results[ 0 ].x, 0 )
		assert.equal( results[ 0 ].y, 0 )
		assert.equal( results[ 0 ].payload.toString(), "A" )
		assert.equal( results[ 1 ].payload.toString(), "B" )
		assert.equal( results[ 2 ].payload.toString(), "C" )
		assert.equal( results[ 3 ].payload, null ) // empty tile
	} )

	test( "writer functionality", () => {

		cleanup()

		TBC.create( testFile, 32, 0, 0, 2, 2 )
		const header = TBC.readHeader( testFile )
		const writer = TBC.getWriter( testFile )

		writer.write( 0, 0, Buffer.from( "First" ) )
		writer.write( 1, 1, Buffer.from( "Second" ) )
		writer.write( 2, 2, Buffer.from( "Third" ) )

		// Test before closing
		assert.equal( TBC.read( testFile, header, 0, 0 ).toString(), "First" )

		// Clear a tile
		writer.clear( 1, 1 )

		writer.close()

		// Test after closing
		assert.equal( TBC.read( testFile, header, 0, 0 ).toString(), "First" )
		assert.equal( TBC.read( testFile, header, 1, 1 ), null ) // cleared
		assert.equal( TBC.read( testFile, header, 2, 2 ).toString(), "Third" )
	} )

	test( "clearTile and clearAll", () => {

		cleanup()

		TBC.create( testFile, 16, 0, 0, 1, 1 )
		const header = TBC.readHeader( testFile )

		TBC.write( testFile, 0, 0, Buffer.from( "A" ) )
		TBC.write( testFile, 1, 1, Buffer.from( "B" ) )

		assert.equal( TBC.hasData( testFile, header, 0, 0 ), true )
		assert.equal( TBC.hasData( testFile, header, 1, 1 ), true )

		// Clear single tile
		TBC.clearTile( testFile, 0, 0 )
		assert.equal( TBC.hasData( testFile, header, 0, 0 ), false )
		assert.equal( TBC.hasData( testFile, header, 1, 1 ), true )

		// Clear all tiles
		TBC.clearAll( testFile )
		assert.equal( TBC.hasData( testFile, header, 0, 0 ), false )
		assert.equal( TBC.hasData( testFile, header, 1, 1 ), false )
	} )

	test( "out of bounds operations", () => {

		cleanup()

		TBC.create( testFile, 16, 5, 5, 7, 7 )
		const header = TBC.readHeader( testFile )

		// Read out of bounds should return null
		assert.equal( TBC.read( testFile, header, 0, 0 ), null )
		assert.equal( TBC.read( testFile, header, 10, 10 ), null )

		// hasData out of bounds should return false
		assert.equal( TBC.hasData( testFile, header, 0, 0 ), false )
		assert.equal( TBC.hasData( testFile, header, 10, 10 ), false )
	} )
} )
