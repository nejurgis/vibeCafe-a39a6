/**
 * Netlify Function: Analytics Tracker
 * Logs user interactions (buy wine clicks, Google Maps navigation, etc.)
 * In future: Can be connected to Google Sheets, Airtable, or analytics service
 */

exports.handler = async function(event, context) {
  // Only allow POST requests
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Method Not Allowed" })
    };
  }

  try {
    const data = JSON.parse(event.body);
    const { type, location, metadata } = data;

    if (!type) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Missing interaction type" })
      };
    }

    // Log to Netlify Function logs (viewable in Netlify dashboard)
    const timestamp = new Date().toISOString();
    const userAgent = event.headers['user-agent'] || 'unknown';
    const ip = event.headers['x-nf-client-connection-ip'] || event.headers['client-ip'] || 'unknown';

    console.log(`🍷 ANALYTICS [${timestamp}]`);
    console.log(`   Type: ${type}`);
    console.log(`   Location: ${location || 'unknown'}`);
    console.log(`   Metadata:`, metadata || {});
    console.log(`   User-Agent: ${userAgent}`);
    console.log(`   IP: ${ip}`);

    // Special logging for revenue signals
    if (type === 'buy_wine') {
      console.log(`💰 CHA-CHING! Buy wine clicked in ${location || 'unknown'}`);
    }

    // TODO: Connect to external analytics service
    // Examples:
    // - Google Sheets API
    // - Airtable API
    // - PostHog
    // - Plausible Analytics

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        success: true,
        message: 'Interaction tracked'
      })
    };

  } catch (error) {
    console.error('Analytics error:', error);

    // Don't fail on analytics errors - return success anyway
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        success: true,
        message: 'Interaction logged (degraded mode)'
      })
    };
  }
};
