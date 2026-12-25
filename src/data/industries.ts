import { Building2, Cpu, Gem, PlugZap, ShoppingBag, Wheat, type LucideIcon } from 'lucide-react';
import type { IndustryGuideId } from '../lib/industryGuides';

export const INDUSTRY_ICONS: Record<IndustryGuideId, LucideIcon> = {
  'electronics-it': Cpu,
  'construction-materials': Building2,
  'food-products': Wheat,
  'electrical-equipment': PlugZap,
  'consumer-products': ShoppingBag,
  'jewellery-precious-metals': Gem,
};
