// HU-000 · Mapa público del inicio: parqueaderos ficticios de Pereira / Dosquebradas
// con los espacios libres reales de cada zona. No requiere sesión ni expone datos personales.
import { getZonesOverview } from '../services/driverParkingService.js';
import { getVehicleRates } from '../services/vehicleRateService.js';
import { buildPublicLots } from '../utils/parkingLots.js';

// GET /api/public/zones
export async function publicZones(req, res) {
  try {
    const [zones, rates] = await Promise.all([getZonesOverview(), getVehicleRates()]);
    res.set('Cache-Control', 'no-store');
    res.json({ lots: buildPublicLots(zones, rates) });
  } catch (error) {
    console.error('GET /api/public/zones:', error.message);
    res.status(503).json({ error: 'Live availability is temporarily unavailable.' });
  }
}
