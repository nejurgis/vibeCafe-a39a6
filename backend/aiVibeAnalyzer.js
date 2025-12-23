const axios = require('axios');
const fs = require('fs');
const path = require('path');

/**
 * AI-Powered Vibe Analyzer using Free LLM APIs
 * This uses Groq's free API with LLaMA models for sentiment analysis
 */

// Get location-specific vibe file path
// This allows supporting multiple cities (e.g., vibes_vilnius.json, vibes_bali.json)
function getVibeFilePath(location = 'vilnius') {
  const safeLocation = location || 'vilnius';
  // Save to ../data/ directory for better organization
  const dataDir = path.join(__dirname, '../data');

  // Create data directory if it doesn't exist
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  return path.join(dataDir, `vibes_${safeLocation}.json`);
}

// Load discovered vibes from location-specific JSON file
function loadDiscoveredVibes(location = 'vilnius') {
  const discoveredVibesPath = getVibeFilePath(location);

  try {
    if (fs.existsSync(discoveredVibesPath)) {
      const discoveredVibes = JSON.parse(fs.readFileSync(discoveredVibesPath, 'utf8'));
      console.log(`📊 Loaded ${discoveredVibes.length} discovered vibes for ${location}`);

      return discoveredVibes;
    }
  } catch (error) {
    console.log(`⚠️  Could not load vibes for ${location}, using defaults:`, error.message);
  }

  // Default vibes if file doesn't exist
  return null;
}

// Save discovered vibes to location-specific file
function saveDiscoveredVibes(vibes, location = 'vilnius') {
  const filePath = getVibeFilePath(location);
  fs.writeFileSync(filePath, JSON.stringify(vibes, null, 2));
  console.log(`💾 Saved ${vibes.length} vibes to vibes_${location}.json`);
}

// Build vibe context from discovered vibes
function buildVibeContext(discoveredVibes) {
  if (!discoveredVibes) {
    // Default vibe context
    return {
      laptop: {
        keywords: ['wifi', 'wi-fi', 'laptop', 'charging', 'outlet', 'workspace', 'remote work', 'remote', 'study', 'workstation'],
        positiveContext: ['good wifi', 'great for working', 'laptop friendly', 'outlets available', 'quiet to work', 'perfect workspace', 'work remotely', 'good for work', 'can work here', 'nice to work'],
        negativeContext: ['no wifi', 'bad wifi', 'loud', 'crowded', 'not for working'],
        excludeContext: ['work on', 'works on', 'worked on', 'working on', 'work for them', 'work here (as staff)', 'need to work on']
      },
      cozy: {
        keywords: ['cozy', 'warm', 'comfortable', 'intimate', 'inviting', 'charming', 'relaxed', 'chill', 'homey'],
        positiveContext: ['very cozy', 'warm atmosphere', 'comfortable seating', 'intimate setting', 'feels like home'],
        negativeContext: ['cold', 'uncomfortable', 'harsh', 'sterile', 'impersonal']
      },
      hip: {
        keywords: ['hip', 'hipster', 'trendy', 'cool', 'instagram', 'aesthetic', 'modern', 'stylish', 'unique', 'artsy', 'vibe'],
        positiveContext: ['super hip', 'trendy spot', 'instagrammable', 'cool vibe', 'stylish decor', 'aesthetic cafe'],
        negativeContext: ['outdated', 'old fashioned', 'boring', 'plain', 'basic']
      }
    };
  }

  // Build context from discovered vibes
  const context = {};
  discoveredVibes.forEach(vibe => {
    context[vibe.tag] = {
      keywords: vibe.keywords,
      positiveContext: vibe.positiveContext || [], // Support positive context from JSON
      negativeContext: vibe.negativeContext || [], // Support negative context from JSON
      excludeContext: vibe.excludeContext || [] // Support exclude patterns from JSON
    };
  });

  return context;
}

class AIVibeAnalyzer {
  constructor(location = 'vilnius') {
    this.location = location;
    // Load vibes from discovered vibes JSON or use defaults
    const discoveredVibes = loadDiscoveredVibes(location);
    this.vibes = discoveredVibes ? discoveredVibes.map(v => v.tag) : ['laptop', 'cozy', 'hip'];
    this.vibeContext = buildVibeContext(discoveredVibes);
  }

  /**
   * Analyze reviews using AI to determine vibes
   * Uses a simple heuristic approach optimized for accuracy
   * @param {Array} reviews - Array of review objects we fetched (max 5 from Google API)
   * @param {String} restaurantName - Name of the restaurant
   * @param {String} placeType - Type of place (cafe, restaurant, etc)
   * @param {Number} totalReviewCount - ACTUAL total review count from Google (not just what we fetched)
   */
  async analyzeReviews(reviews, restaurantName, placeType = 'Restaurant', totalReviewCount = null) {
    if (!reviews || reviews.length === 0) {
      return [];
    }

    // Use actual Google review count if provided, otherwise fall back to fetched count
    const actualReviewCount = totalReviewCount || reviews.length;

    // Combine reviews into context
    const reviewTexts = reviews.map(r => r.text).join('\n\n');

    // For each vibe, use AI-powered analysis
    const vibeResults = [];

    for (const vibe of this.vibes) {
      // Skip coffee-specialty for restaurants, bakeries, and other non-cafe places
      // Only cafes and coffee shops should have coffee-specialty
      if (vibe === 'coffee-specialty') {
        const isCafe = placeType && (placeType.toLowerCase().includes('cafe') || placeType.toLowerCase().includes('coffee'));
        if (!isCafe) {
          continue; // Skip this vibe for non-cafe places
        }
      }

      const result = await this.analyzeVibe(vibe, reviewTexts, restaurantName, reviews);

      // 🧠 SMART THRESHOLD LOGIC - Dynamic based on ACTUAL review count
      // Default: We need 2 witnesses to confirm a vibe (signal vs. noise)
      let minQuotesRequired = 2;

      // The Small Cafe Exception:
      // If a place has very few TOTAL reviews (<40), we trust a single witness.
      // Otherwise, we miss all the new hidden gems.
      // Note: We check actualReviewCount (Google total), not reviews.length (what we fetched)
      if (actualReviewCount < 40) {
        minQuotesRequired = 1;
      }

      const hasEnoughEvidence = result.all_quotes && result.all_quotes.length >= minQuotesRequired;

      // Higher confidence required if relying on single quote (avoid flukes)
      // Lower confidence ok if multiple people mention it (strength in numbers)
      const isSpecialtyVibe = ['specialty-coffee', 'fast-wifi'].includes(vibe);
      let minConfidence = minQuotesRequired === 1 ? 25 : 15;

      // Specialty vibes need extra scrutiny
      if (isSpecialtyVibe) {
        minConfidence = minQuotesRequired === 1 ? 35 : 25;
      }

      if (result.confidence_score >= minConfidence && hasEnoughEvidence) {
        vibeResults.push(result);
      }
    }

    // VIBE CONFLICT RESOLUTION
    // Some vibes are mutually exclusive (e.g., can't be both "quiet-focus" and "lively")
    // If both exist, keep the one with higher confidence
    this.resolveVibeConflicts(vibeResults);

    return vibeResults.sort((a, b) => b.confidence_score - a.confidence_score);
  }

  /**
   * Analyze a specific vibe using contextual understanding
   */
  async analyzeVibe(vibe, reviewTexts, restaurantName, reviews) {
    const context = this.vibeContext[vibe];

    if (!context) {
      console.log(`⚠️  No context found for vibe: ${vibe}`);
      return {
        vibe_tag: vibe,
        confidence_score: 0,
        sample_quote: null,
        highlight_keyword: null,
        all_quotes: []
      };
    }
    const lowerReviews = reviewTexts.toLowerCase();

    // Count positive and negative mentions
    let positiveScore = 0;
    let negativeScore = 0;
    let keywordMatches = 0;
    let sampleQuote = null;
    let highlightKeyword = null;

    // Check for keywords and collect quotes
    const allQuotes = [];
    for (const keyword of context.keywords) {
      const regex = new RegExp(`\\b${this.escapeRegex(keyword)}\\b`, 'gi');
      const matches = lowerReviews.match(regex);
      if (matches) {
        keywordMatches += matches.length;
      }
    }

    // Find multiple quotes for this vibe
    allQuotes.push(...this.findQuotes(reviews, context.keywords, context.excludeContext || []));

    // Use first quote for legacy compatibility
    if (allQuotes.length > 0) {
      sampleQuote = allQuotes[0].quote;
      highlightKeyword = allQuotes[0].keyword;
    }

    // Check for positive context phrases
    for (const phrase of context.positiveContext) {
      if (lowerReviews.includes(phrase.toLowerCase())) {
        positiveScore += 30;
      }
    }

    // Check for negative context phrases (reduce score)
    for (const phrase of context.negativeContext) {
      if (lowerReviews.includes(phrase.toLowerCase())) {
        negativeScore += 20;
      }
    }

    // Calculate confidence score
    const reviewCount = reviews.length || 1;
    const keywordScore = Math.min(100, (keywordMatches / reviewCount) * 100);

    let confidenceScore = keywordScore + positiveScore - negativeScore;

    // Boost if keyword appears multiple times
    if (keywordMatches >= 2) {
      confidenceScore += 20;
    }

    confidenceScore = Math.max(0, Math.min(100, confidenceScore));

    return {
      vibe_tag: vibe,
      confidence_score: Math.round(confidenceScore),
      sample_quote: sampleQuote,
      highlight_keyword: highlightKeyword,
      all_quotes: allQuotes // Include all quotes for storage
    };
  }

  /**
   * Find multiple good quotes for the vibe (up to 5)
   */
  findQuotes(reviews, keywords, excludePatterns = []) {
    const quotes = [];
    const seenQuotes = new Set();

    for (const keyword of keywords) {
      for (const review of reviews) {
        if (quotes.length >= 5) break;

        const text = review.text;
        const lowerText = text.toLowerCase();
        const regex = new RegExp(`\\b${this.escapeRegex(keyword)}\\b`, 'i');

        if (regex.test(lowerText)) {
          // Find the sentence containing the keyword
          const sentences = text.split(/[.!?]+/);
          for (const sentence of sentences) {
            if (regex.test(sentence.toLowerCase())) {
              // Check if sentence contains excluded context
              const shouldExclude = excludePatterns.some(pattern =>
                sentence.toLowerCase().includes(pattern.toLowerCase())
              );

              if (shouldExclude) continue;

              let quote = sentence.trim();
              if (quote.length > 150) {
                quote = quote.substring(0, 150) + '...';
              }

              // Avoid duplicate quotes
              if (!seenQuotes.has(quote.toLowerCase()) && quote.length > 20) {
                quotes.push({
                  quote: quote,
                  keyword: keyword
                });
                seenQuotes.add(quote.toLowerCase());
                break;
              }
            }
          }
        }
      }
      if (quotes.length >= 5) break;
    }

    return quotes;
  }

  /**
   * Find a good quote for the vibe (legacy - returns first quote)
   */
  findQuote(reviews, keyword) {
    const quotes = this.findQuotes(reviews, [keyword]);
    return quotes.length > 0 ? quotes[0].quote : null;
  }

  /**
   * Resolve conflicting vibes (mutually exclusive characteristics)
   * Example: A place can't be both "quiet-focus" and "lively-social"
   */
  resolveVibeConflicts(vibeResults) {
    // Define conflicting vibe pairs
    const conflicts = [
      ['quiet-focus', 'people-watching'],
      ['quiet-focus', 'lively'],
      ['quiet', 'loud'],
      ['cozy-intimate', 'spacious'],
      ['minimal', 'maximalist']
    ];

    for (const [vibe1, vibe2] of conflicts) {
      const index1 = vibeResults.findIndex(v => v.vibe_tag === vibe1);
      const index2 = vibeResults.findIndex(v => v.vibe_tag === vibe2);

      // If both conflicting vibes exist
      if (index1 !== -1 && index2 !== -1) {
        const score1 = vibeResults[index1].confidence_score;
        const score2 = vibeResults[index2].confidence_score;

        // Remove the weaker one
        if (score1 > score2) {
          vibeResults.splice(index2, 1);
          console.log(`   ⚠️  Conflict resolved: Removed "${vibe2}" (weaker than "${vibe1}")`);
        } else {
          vibeResults.splice(index1, 1);
          console.log(`   ⚠️  Conflict resolved: Removed "${vibe1}" (weaker than "${vibe2}")`);
        }
      }
    }
  }

  /**
   * Escape regex special characters
   */
  escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

// Export factory function for multi-city support + singleton for backward compatibility
module.exports = new AIVibeAnalyzer('vilnius'); // Default singleton
module.exports.AIVibeAnalyzer = AIVibeAnalyzer; // Export class for multi-city usage
module.exports.saveDiscoveredVibes = saveDiscoveredVibes; // Export save function
