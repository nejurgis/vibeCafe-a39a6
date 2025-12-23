/**
 * Vibe Analyzer - City-Calibrated Ranking System
 *
 * This module calculates "vibe potential" scores for cafes/restaurants
 * that adapt to each city's tourist density and review patterns.
 *
 * The same 1000 reviews means different things in different cities:
 * - Canggu: "Just getting started" (tourist hotspot)
 * - Vilnius: "National monument" (smaller city)
 */

class VibeAnalyzer {
  /**
   * Calculate the vibe potential score for a place using city-specific calibration
   *
   * @param {Object} place - The place object from Google Places
   * @param {Object} calibration - City-specific calibration settings from locations.json
   * @returns {Number} - Vibe potential score (0-100+)
   */
  calculateVibePotential(place, calibration) {
    const reviewCount = place.user_ratings_total || 0;
    const rating = place.rating || 0;
    const reviews = place.reviews || [];

    // 1. RELATIVE FLOOR - Minimum requirements adapted to city size
    if (reviewCount < calibration.min_reviews) return 0;
    if (rating < calibration.min_rating) return 0;

    // Base score: Exponential rating curve (rewards high ratings)
    let score = Math.pow(rating, 3);

    // 2. RELATIVE "LEGEND" CURVE
    // High review count can mean different things:
    // - Above legend_threshold + high rating = Local Legend
    // - Above legend_threshold + medium rating = Tourist Trap
    if (reviewCount > calibration.legend_threshold) {
      if (rating >= 4.6) {
        score *= 1.3; // It's a Legend (relative to THIS city)
      } else if (rating >= 4.4) {
        score *= 0.9; // Popular but not exceptional
      } else {
        score *= 0.6; // Likely a Tourist Trap
      }
    }
    // 3. RELATIVE "TOURIST TRAP" DETECTION
    // Very high reviews without excellent rating = trap
    else if (reviewCount > calibration.trap_threshold) {
      if (rating < 4.5) {
        score *= 0.5; // Definite tourist trap
      }
    }
    // 4. RELATIVE "SWEET SPOT" - The Discovery Zone
    // Sweet spot: enough proof, not too popular
    // This is where hidden gems live (10-50% of legend threshold)
    else if (reviewCount >= calibration.sweet_spot_min &&
             reviewCount <= calibration.sweet_spot_max) {
      score *= 1.4; // Discovery Zone boost!
    }
    // 5. RELATIVE "HIDDEN GEM" - Very few reviews but excellent
    // Below sweet spot minimum but has excellent rating
    else if (reviewCount < calibration.sweet_spot_min) {
      if (rating >= 4.7) {
        score *= 1.2; // Undiscovered gem
      } else if (rating >= 4.5) {
        score *= 1.0; // Decent but needs more proof
      } else {
        score *= 0.7; // Too risky
      }
    }

    // 6. REVIEW QUALITY SIGNALS (if reviews are available)
    // Boost score if reviews mention nomad-friendly keywords
    if (reviews && reviews.length > 0) {
      const reviewTexts = reviews.map(r => r.text || '').join(' ').toLowerCase();

      const nomadKeywords = ['wifi', 'laptop', 'work', 'remote', 'coworking', 'quiet'];
      const vibeKeywords = ['cozy', 'aesthetic', 'atmosphere', 'vibe', 'ambiance'];
      const qualityKeywords = ['specialty', 'quality', 'best', 'excellent', 'amazing'];

      let keywordBonus = 0;

      nomadKeywords.forEach(keyword => {
        if (reviewTexts.includes(keyword)) keywordBonus += 0.05;
      });

      vibeKeywords.forEach(keyword => {
        if (reviewTexts.includes(keyword)) keywordBonus += 0.03;
      });

      qualityKeywords.forEach(keyword => {
        if (reviewTexts.includes(keyword)) keywordBonus += 0.02;
      });

      score *= (1 + Math.min(keywordBonus, 0.3)); // Max 30% bonus from keywords
    }

    return Math.round(score);
  }

  /**
   * Calculate quality score for initial filtering during search
   * This is a simpler version used by googlePlaces.js for search ranking
   *
   * @param {Object} place - The place object from Google Places
   * @param {Object} calibration - City-specific calibration settings
   * @returns {Number} - Quality score for ranking search results
   */
  calculateQualityScore(place, calibration) {
    const reviewCount = place.user_ratings_total || 0;
    const rating = place.rating || 0;

    // Skip places below minimum threshold
    if (rating < calibration.min_rating) return 0;

    let qualityScore = 0;

    // Base score: Rating (scaled to city's minimum)
    // Example: If min is 4.2, then 4.2 = 0 pts, 5.0 = 60 pts
    const ratingRange = 5.0 - calibration.min_rating;
    qualityScore += ((rating - calibration.min_rating) / ratingRange) * 60;

    // Review count bonuses (adapted to city size)
    const sweetSpotMin = calibration.sweet_spot_min;
    const sweetSpotMax = calibration.sweet_spot_max;
    const legendThreshold = calibration.legend_threshold;

    // Sweet spot: Hidden gems with enough reviews to trust
    if (reviewCount >= sweetSpotMin && reviewCount <= sweetSpotMax) {
      qualityScore += 30; // Hidden gem bonus
    }
    // Popular: Community favorites (above sweet spot, below legend)
    else if (reviewCount > sweetSpotMax && reviewCount <= legendThreshold) {
      qualityScore += 25; // Community favorite bonus
    }
    // Very popular: Still local, not a chain
    else if (reviewCount > legendThreshold && reviewCount <= calibration.trap_threshold) {
      if (rating >= 4.6) {
        qualityScore += 20; // Legend status
      } else {
        qualityScore += 10; // Popular but not legendary
      }
    }
    // Too few reviews
    else if (reviewCount < sweetSpotMin) {
      qualityScore -= 10; // Too new/unproven
    }
    // Too many reviews (likely chain or tourist trap)
    else if (reviewCount > calibration.trap_threshold) {
      if (rating >= 4.7) {
        qualityScore += 5; // Exception for exceptional places
      } else {
        qualityScore -= 15; // Likely tourist trap
      }
    }

    return Math.max(0, qualityScore);
  }

  /**
   * Classify a place based on its review count and rating
   *
   * @param {Object} place - The place object
   * @param {Object} calibration - City calibration settings
   * @returns {String} - Classification label
   */
  classifyPlace(place, calibration) {
    const reviewCount = place.user_ratings_total || 0;
    const rating = place.rating || 0;

    if (reviewCount > calibration.legend_threshold && rating >= 4.6) {
      return 'legend';
    } else if (reviewCount > calibration.trap_threshold && rating < 4.5) {
      return 'tourist-trap';
    } else if (reviewCount >= calibration.sweet_spot_min && reviewCount <= calibration.sweet_spot_max) {
      return 'hidden-gem';
    } else if (reviewCount < calibration.sweet_spot_min && rating >= 4.7) {
      return 'undiscovered';
    } else if (reviewCount > calibration.sweet_spot_max && reviewCount <= calibration.legend_threshold) {
      return 'community-favorite';
    } else {
      return 'standard';
    }
  }
}

// Export singleton instance
module.exports = new VibeAnalyzer();
module.exports.VibeAnalyzer = VibeAnalyzer;
