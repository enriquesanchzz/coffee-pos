import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreProduct } from "@/lib/online-store";
import { deliveryFeeSummary, freeDeliverySummary, zonesPhrase } from "@/lib/delivery-zones-shared";
import { getSignedInCustomer } from "@/lib/customer-account";
import { getStoreComplements } from "@/lib/complements";
import { orNotFound } from "@/lib/not-found";
import { absoluteUrl, publicSiteOrigin } from "@/lib/public-site";
import { fulfillmentPhrase, metaDescription, payOptionsPhrase, productQuestionHref, publicAddress, returnsPhrase } from "@/lib/store-text";
import { productCategoryLinks } from "@/lib/store-look";
import { breadcrumbJsonLd, gtinOf } from "@/lib/store-seo";
import { JsonLd } from "@/components/publico/json-ld";
import { formatCurrency } from "@/lib/utils";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreProductView } from "@/components/publico/store-product";
import { getProductReviews } from "@/lib/reviews";
import { ProductReviews } from "@/components/publico/product-reviews";

// Descripción, canónica y Open Graph de cada producto (antes heredaba
// "Punto de venta para …" del POS, y así salía en Google y en WhatsApp).
export async function generateMetadata({ params }: { params: Promise<{ productId: string }> }): Promise<Metadata> {
  const { productId } = await params;
  const [settings, product] = await Promise.all([getBusinessSettings(), getStoreProduct(productId)]);
  const { publicSiteName } = settings;
  if (!product) return { title: { absolute: publicSiteName } };
  const title = `${product.name} · ${publicSiteName}`;
  const minPrice = Math.min(...product.variants.map((v) => v.price));
  const description = metaDescription(
    product.description,
    `${product.name} en ${publicSiteName}: ${formatCurrency(minPrice)}. ${fulfillmentPhrase(settings)}`
  );
  const url = absoluteUrl(`/tienda/producto/${product.id}`);
  const image = absoluteUrl(product.imageUrl);
  return {
    title: { absolute: title },
    description,
    alternates: url ? { canonical: url } : undefined,
    openGraph: { type: "website", siteName: publicSiteName, title, description, url, images: image ? [{ url: image }] : undefined },
  };
}

export default async function TiendaProductoPage({ params }: { params: Promise<{ productId: string }> }) {
  const [settings, onlinePayment] = await Promise.all([getBusinessSettings(), isOnlinePaymentReady()]);
  if (!settings.storeOpen) redirect(settings.storeComingSoon ? "/tienda" : "/registro");
  const { productId } = await params;
  const [product, customer, [complement = null]] = await Promise.all([
    orNotFound(getStoreProduct(productId)),
    getSignedInCustomer(),
    getStoreComplements([productId], { limit: 1, quickAdd: true }),
  ]);
  const reviews = await getProductReviews(product.id);

  // Datos estructurados para Google (precio y existencias por opción).
  const origin = publicSiteOrigin();
  const crumbs = breadcrumbJsonLd(origin, [
    { label: "Tienda", href: "/tienda" },
    ...productCategoryLinks(product),
    { label: product.name, href: `/tienda/producto/${product.id}` },
  ]);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    image: product.images.map((u) => absoluteUrl(u)).filter(Boolean),
    category: product.category,
    brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
    url: absoluteUrl(`/tienda/producto/${product.id}`),
    // Estrellas en Google: solo con opiniones reales de compradores.
    aggregateRating:
      reviews.count > 0 && reviews.average !== null
        ? { "@type": "AggregateRating", ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 }
        : undefined,
    offers: product.variants.map((v) => ({
      "@type": "Offer",
      gtin: gtinOf(v.barcode),
      name: v.name,
      price: v.price.toFixed(2),
      priceCurrency: "MXN",
      // Oferta relámpago: el precio de oferta vale hasta que termina.
      priceValidUntil: product.flash ? new Date(product.flash.endsAt).toISOString() : undefined,
      availability: v.available > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: origin ? `${origin}/tienda/producto/${product.id}` : undefined,
      seller: { "@type": "Organization", name: settings.publicSiteName },
    })),
  };

  return (
    <StoreShell settings={settings}>
      <JsonLd data={jsonLd} />
      <JsonLd data={crumbs} />
      <StoreProductView
        product={product}
        delivery={{
          pickupEnabled: settings.storePickupEnabled,
          deliveryEnabled: settings.storeDeliveryEnabled,
          storeAddress: publicAddress(settings),
          deliveryFee: deliveryFeeSummary(settings.deliveryZones).fee,
          deliveryFeeVaries: deliveryFeeSummary(settings.deliveryZones).varies,
          freeDeliveryFrom: freeDeliverySummary(settings.deliveryZones).from,
          freeDeliveryVaries: freeDeliverySummary(settings.deliveryZones).varies,
          deliveryArea: zonesPhrase(settings.deliveryZones),
          payMoment: payOptionsPhrase(settings, onlinePayment),
        }}
        cartDelivery={{
          enabled: settings.storeDeliveryEnabled,
          zones: settings.deliveryZones.map(({ fee, freeFrom }) => ({ fee, freeFrom })),
        }}
        sizeGuide={settings.storeSizeGuide}
        help={{
          returns: returnsPhrase(settings.storeReturnDays, product.secondHand, settings),
          whatsappHref: productQuestionHref(
            settings.whatsappPhone ?? settings.phone,
            product.name,
            absoluteUrl(`/tienda/producto/${product.id}`)
          ),
        }}
        customer={customer ? { name: customer.name, phone: customer.phone } : null}
        complement={complement}
      />
      <ProductReviews reviews={reviews} />
    </StoreShell>
  );
}
