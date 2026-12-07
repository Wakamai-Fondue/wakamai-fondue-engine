export const COMBINATIONS_MAX_CAPACITY = 10000;
export const COMBINATIONS_MAX_DISPLAY = 250;

export function createGlyphToCharMapper(cmap) {
	const charForCache = new Map();

	return function charFor(glyphid) {
		if (charForCache.has(glyphid)) {
			return charForCache.get(glyphid);
		}
		const result = cmap.reverse(glyphid).unicode;
		charForCache.set(glyphid, result);
		return result;
	};
}

// [1,2,3] + [3,4,5] = [1,2,3,4,5]
export function mergeUniqueCoverage(existing, addition) {
	return [...new Set([...(existing || []), ...addition])];
}

// Returns all glyphs for this coverage in the same order as
// the coverage. E.g. ranges 10-12 and 20 = [10, 11, 12, 20]
// Note: not just when mapped to a character!
export function glyphsFromCoverage(coverage) {
	if (coverage.glyphArray) {
		return [...coverage.glyphArray];
	}

	const glyphs = [];
	for (const range of coverage.rangeRecords) {
		for (let g = range.startGlyphID; g < range.endGlyphID + 1; g++) {
			glyphs.push(g);
		}
	}
	return glyphs;
}

function outputsFor(subtable, inputGlyph, coverageIndex, charFor) {
	const char = charFor(inputGlyph);

	if (subtable.type === 3) {
		return subtable
			.getAlternateSet(coverageIndex)
			.alternateGlyphIDs.map((glyph) => ({ glyph, char }));
	}
	if (subtable.type === 4) {
		const ligatureSet = subtable.getLigatureSet(coverageIndex);
		const outputs = [];

		ligatureSet.ligatureOffsets.forEach((_, i) => {
			const ligature = ligatureSet.getLigature(i);
			const chars = [inputGlyph, ...ligature.componentGlyphIDs].map(
				charFor
			);
			if (chars.includes(undefined)) return;

			outputs.push({
				glyph: ligature.ligatureGlyph,
				char: chars.join(""),
			});
		});

		return outputs;
	}
	if (subtable.format === 1) {
		return [{ glyph: (inputGlyph + subtable.deltaGlyphID) % 65536, char }];
	}
	return [{ glyph: subtable.substituteGlyphIDs[coverageIndex], char }];
}

// Returns which feature turned which character into a glyph,
// e.g. { 512: [{ feature: "ss01", char: "0", lookupIndex: 12 }] }
// Only type 1, 3 and 4 for now!!
export function createProducedByMap(GSUB, features, charFor) {
	const producedBy = {};

	features.forEach((feature) => {
		if (!feature || !feature.lookupListIndices) return;

		feature.lookupListIndices.forEach((lookupIndex) => {
			const lookup = GSUB.getLookup(lookupIndex);

			lookup.subtableOffsets.forEach((_, i) => {
				const subtable = lookup.getSubTable(i);
				// Bail if we don't support this lookup yet
				if (![1, 3, 4].includes(subtable.type)) return;

				const inputGlyphs = glyphsFromCoverage(
					subtable.getCoverageTable()
				);

				inputGlyphs.forEach((inputGlyph, coverageIndex) => {
					if (charFor(inputGlyph) === undefined) return;

					const outputs = outputsFor(
						subtable,
						inputGlyph,
						coverageIndex,
						charFor
					);

					outputs.forEach(({ glyph: outputGlyph, char }) => {
						producedBy[outputGlyph] = producedBy[outputGlyph] || [];
						producedBy[outputGlyph].push({
							feature: feature.featureTag,
							char: char,
							lookupIndex: lookupIndex,
						});
					});
				});
			});
		});
	});

	return producedBy;
}

// Returns the characters this feature changes when combined
// with another feature, e.g. { ss01: ["0", "1"] }
// The OTHER feature's lookup needs to happen first!
export function findCombinesWith(GSUB, feature, producedBy, charFor) {
	const combinesWith = {};

	feature.lookupListIndices.forEach((lookupIndex) => {
		const lookup = GSUB.getLookup(lookupIndex);

		lookup.subtableOffsets.forEach((_, i) => {
			const subtable = lookup.getSubTable(i);
			if (subtable.type !== 1 && subtable.type !== 3) return;

			const glyphs = glyphsFromCoverage(subtable.getCoverageTable());

			glyphs.forEach((glyph) => {
				if (charFor(glyph) !== undefined) return;

				const producers = producedBy[glyph] || [];
				producers.forEach((producer) => {
					if (producer.feature === feature.featureTag) return;
					if (producer.lookupIndex >= lookupIndex) return;

					combinesWith[producer.feature] = mergeUniqueCoverage(
						combinesWith[producer.feature],
						[producer.char]
					);
				});
			});
		});
	});

	return combinesWith;
}

// Returns glyphs that are mapped directly to characters for
// this coverage. If a glyph maps to another glyph, it's
// ignored.
// If only a specific rangeRecord needs to be processed, e.g.
// for lookup type 3, you can pass the desired index.
export function charactersFromGlyphs(coverage, charFor, index) {
	let results = [];

	if (!coverage.glyphArray) {
		let records;
		if (index >= 0) {
			records = coverage.rangeRecords.filter((_, i) => index !== i);
		} else {
			records = coverage.rangeRecords;
		}
		// Glyphs in start/end ranges
		for (const range of records) {
			for (let g = range.startGlyphID; g < range.endGlyphID + 1; g++) {
				const char = charFor(g);
				if (char !== undefined) {
					results.push(char);
				}
			}
		}
	} else {
		// Individual glyphs
		for (const g of coverage.glyphArray) {
			const char = charFor(g);
			if (char !== undefined) {
				results.push(char);
			}
		}
	}
	return results;
}

export const createType6Summary = (feature, randomize, uniqueOnly) => {
	let allInputs = [];
	let allBacktracks = [];
	let allLookaheads = [];

	const shuffleArray = (array) => {
		for (let i = array.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[array[i], array[j]] = [array[j], array[i]];
		}
		return array;
	};

	// Create unique combinations of backtrack+input and input+lookahead
	const uniqueCombinationsSet = new Set();
	const atCapacity = () =>
		uniqueCombinationsSet.size >= COMBINATIONS_MAX_CAPACITY;

	lookups: for (const lookup of feature["lookups"]) {
		if (lookup.type !== 6) continue;

		// Create combinations based on position
		for (const key in Object.entries(lookup["input"])) {
			const inputChars = lookup["input"][key] || [];
			const backtrackChars = lookup["backtrack"][key] || [];
			const lookaheadChars = lookup["lookahead"][key] || [];

			// Collect all characters for the full summary
			allInputs = [...new Set(allInputs.concat(inputChars))];
			if (backtrackChars.length > 0) {
				allBacktracks = [
					...new Set(allBacktracks.concat(backtrackChars)),
				];
			}
			if (lookaheadChars.length > 0) {
				allLookaheads = [
					...new Set(allLookaheads.concat(lookaheadChars)),
				];
			}

			// Create combinations based on what context is required
			const hasBacktrack = backtrackChars.length > 0;
			const hasLookahead = lookaheadChars.length > 0;

			if (hasBacktrack && hasLookahead) {
				// Full context: backtrack + input + lookahead triplets
				for (const backtrackChar of backtrackChars) {
					for (const inputChar of inputChars) {
						for (const lookaheadChar of lookaheadChars) {
							uniqueCombinationsSet.add(
								backtrackChar + inputChar + lookaheadChar
							);
							if (atCapacity()) break lookups;
						}
					}
				}
			} else if (hasBacktrack) {
				// Backtrack + input pairs
				for (const backtrackChar of backtrackChars) {
					for (const inputChar of inputChars) {
						uniqueCombinationsSet.add(backtrackChar + inputChar);
						if (atCapacity()) break lookups;
					}
				}
			} else if (hasLookahead) {
				// Input + lookahead pairs
				for (const inputChar of inputChars) {
					for (const lookaheadChar of lookaheadChars) {
						uniqueCombinationsSet.add(inputChar + lookaheadChar);
						if (atCapacity()) break lookups;
					}
				}
			} else {
				// Input only
				for (const inputChar of inputChars) {
					uniqueCombinationsSet.add(inputChar);
					if (atCapacity()) break lookups;
				}
			}
		}
	}

	if (randomize) {
		allInputs = shuffleArray(allInputs);

		if (allBacktracks.length) {
			allBacktracks = shuffleArray(allBacktracks);
		}

		if (allLookaheads.length) {
			allLookaheads = shuffleArray(allLookaheads);
		}
	}

	let allCombinations = [...allInputs, ...allBacktracks, ...allLookaheads];

	const uniqueCombinations = Array.from(uniqueCombinationsSet).sort();
	const totalCombinations = uniqueCombinations.length;
	const isCapped = totalCombinations > COMBINATIONS_MAX_DISPLAY;
	const exceededMax = totalCombinations >= COMBINATIONS_MAX_CAPACITY;
	const cappedCombinations = uniqueCombinations.slice(
		0,
		COMBINATIONS_MAX_DISPLAY
	);

	// Return a small, de-duplicated list of features
	if (uniqueOnly) {
		return {
			uniqueCombinations: cappedCombinations,
			allCombinations: uniqueCombinations,
			totalCombinations: totalCombinations,
			isCapped: isCapped,
			exceededMax: exceededMax,
		};
	}

	// Create a list of all combinations of the characters involved in
	// this lookup
	let summarizedCombinations = allCombinations
		.reduce((a, b) =>
			a.reduce((r, v) => r.concat(b.map((w) => [].concat(v, w))), [])
		)
		.map((a) => {
			if (Array.isArray(a)) {
				return a.join("");
			} else {
				return a;
			}
		});

	// Return the full monty
	return {
		allInputs: allInputs.sort(),
		allBacktracks: allBacktracks.sort(),
		allLookaheads: allLookaheads.sort(),
		summarizedCombinations: summarizedCombinations.sort(),
		uniqueCombinations: cappedCombinations,
		totalCombinations: totalCombinations,
		isCapped: isCapped,
		exceededMax: exceededMax,
	};
};
