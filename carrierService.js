// carrierService.js

const express = require('express');
const router = express.Router();
const axios = require('axios');
require('dotenv').config(); // Carga las variables de entorno

// Verificamos que las variables de entorno estén cargadas
console.log("UPS_CLIENT_ID:", process.env.UPS_CLIENT_ID);
console.log("UPS_CLIENT_SECRET:", process.env.UPS_CLIENT_SECRET);
console.log("UPS_OAUTH_URL:", process.env.UPS_OAUTH_URL);
console.log("UPS_RATE_URL:", process.env.UPS_RATE_URL);

// 1. Función para obtener el token OAuth de UPS
async function getUpsOAuthToken() {
  try {
    const credentials = Buffer
      .from(`${process.env.UPS_CLIENT_ID}:${process.env.UPS_CLIENT_SECRET}`)
      .toString('base64');

    // En la documentación de UPS, "grant_type=client_credentials" suele ser el estándar
    const response = await axios.post(
      process.env.UPS_OAUTH_URL,
      'grant_type=client_credentials', 
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${credentials}`
        }
      }
    );

    const { access_token } = response.data;
    if (!access_token) {
      throw new Error('No se recibió access_token en la respuesta de UPS');
    }

    return access_token;
  } catch (error) {
    console.error("Error al obtener el token OAuth de UPS:", error.message);
    throw error;
  }
}

router.post('/carrier_rates', async (req, res) => {
  try {
    // 2. Obtenemos la info que envía Shopify
    const shippingInfo = req.body;
    console.log("Información recibida de Shopify:", JSON.stringify(shippingInfo, null, 2));

    // Lógica de empaquetado (ejemplo)
    const cajaElegida = {
      dimensiones: { largo: 30, ancho: 20, alto: 10 },
      pesoMaximo: 5000 // en gramos, ajusta según tu caso
    };
    console.log("Caja elegida:", cajaElegida);

    // 3. Convertir el peso a libras si Shopify te lo manda en gramos (o en otra unidad).
    //    Ajusta según tus necesidades reales.
    let pesoEnLibras = shippingInfo.total_weight / 453.59237; 
    pesoEnLibras = parseFloat(pesoEnLibras.toFixed(2)); // Por ejemplo, redondear a 2 decimales

    // 4. Construimos el RateRequest SIN AccessLicenseNumber
    const rateRequestPayload = {
      RateRequest: {
        Request: {
          RequestOption: "Rate",
          TransactionReference: {
            CustomerContext: "Rating and Service"
          }
        },
        Shipment: {
          Shipper: {
            Address: {
              // Ajusta la info de origen
              PostalCode: "12345",
              CountryCode: "US"
            }
          },
          ShipTo: {
            Address: {
              PostalCode: shippingInfo.destination?.postal_code || "00000",
              CountryCode: shippingInfo.destination?.country || "US",
              ResidentialAddressIndicator: ""
            }
          },
          Package: {
            PackagingType: {
              Code: "02" // Caja estándar, ajusta según necesites
            },
            PackageWeight: {
              UnitOfMeasurement: {
                Code: "LBS"
              },
              Weight: pesoEnLibras
            }
          }
        }
      }
    };

    console.log("Payload para UPS (RateRequest):", JSON.stringify(rateRequestPayload, null, 2));

    // 5. Obtenemos el token OAuth
    const accessToken = await getUpsOAuthToken();
    console.log("Token OAuth de UPS obtenido correctamente.");

    // 6. Llamamos al endpoint de rating con el token en la cabecera
    const upsResponse = await axios.post(
      process.env.UPS_RATE_URL,
      rateRequestPayload,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        }
      }
    );

    console.log("Respuesta de UPS:", JSON.stringify(upsResponse.data, null, 2));

    // 7. Procesamos la respuesta
    const ratedShipment = upsResponse.data?.RateResponse?.RatedShipment;
    if (!ratedShipment) {
      throw new Error("No se recibió tarifa de UPS");
    }

    // Ejemplo de cómo obtener la tarifa y el tiempo estimado
    const tarifaUPS = ratedShipment.TotalCharges?.MonetaryValue || "0.00";
    const deliveryTime = ratedShipment.GuaranteedDelivery?.BusinessDaysInTransit || "N/A";

    // 8. Formateamos la respuesta para Shopify
    // Nota: Shopify requiere que el precio esté en centavos (p. ej. 500 = $5.00)
    const totalPriceInCents = (parseFloat(tarifaUPS) * 100).toFixed(0);

    const responsePayload = {
      rates: [
        {
          service_name: "UPS Standard",
          service_code: "ups_standard",
          total_price: totalPriceInCents,
          description: `Entrega en ${deliveryTime} días hábiles`,
          currency: "USD" // Puedes agregar la moneda si fuera necesario
        }
      ]
    };

    console.log("Respuesta a Shopify:", JSON.stringify(responsePayload, null, 2));
    res.json(responsePayload);

  } catch (error) {
    if (error.response && error.response.data) {
      console.error("Error al obtener tarifa de UPS (respuesta):", JSON.stringify(error.response.data, null, 2));
    } else {
      console.error("Error al obtener tarifa de UPS:", error.message);
    }
    res.status(500).json({ error: 'Error interno del servidor al consultar UPS.' });
  }
});

module.exports = router;




