"use client";

import { useState } from 'react';
import Image from 'next/image';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatCurrency } from '@/lib/utils/currency';

export interface OrderItem {
  id: string;
  menuItemId?: string;
  structured_menu_id?: string;
  name: string;
  price: number;
  image_url?: string;
  quantity: number;
  options?: Array<{
    groupId: string;
    groupName: string;
    optionId: string;
    optionName: string;
    priceAdjustment: number;
    quantity: number;
  }>;
  // Structured menu details
  courses?: Array<{
    id: string;
    name: string;
    selectedItems: Array<{
      id: string;
      name: string;
      allergens: string[];
      options?: Array<{
        groupId: string;
        groupName: string;
        optionId: string;
        optionName: string;
        priceAdjustment: number;
        quantity: number;
      }>;
    }>;
  }>;
}

interface OrderItemsListProps {
  items: OrderItem[];
  showPrices?: boolean; // Optional prop to show/hide prices
  className?: string;
}

export function OrderItemsList({ items, showPrices = false, className = "" }: OrderItemsListProps) {
  return (
    <div className={`space-y-4 ${className}`}>
      {items.map((item, index) => (
        <OrderItemRow
          key={item.id}
          item={item}
          showPrice={showPrices}
          isLast={index === items.length - 1}
        />
      ))}
    </div>
  );
}

interface OrderItemRowProps {
  item: OrderItem;
  showPrice: boolean;
  isLast: boolean;
}

function OrderItemRow({ item, showPrice, isLast }: OrderItemRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const t = useTranslations('publicOrders');

  // Calculate pricing - handle both regular items and structured menus
  const basePricePerUnit = item.price;
  const totalOptionsAdjustment = item.options?.reduce((sum, option) =>
    sum + (option.priceAdjustment * option.quantity), 0
  ) || 0;
  const totalPricePerUnit = basePricePerUnit + totalOptionsAdjustment;
  const totalItemPrice = totalPricePerUnit * item.quantity;
  const hasOptions = (item.options?.length || 0) > 0;
  const isStructuredMenu = !!item.structured_menu_id;
  const hasCourses = (item.courses?.length || 0) > 0;
  const hasExpandableContent = hasOptions || hasCourses;

  return (
    <div className={`py-3 ${!isLast ? 'border-b border-gray-100' : ''}`}>
      {/* Main Item Row */}
      <div
        className={`flex items-center gap-3 ${hasExpandableContent ? 'cursor-pointer hover:bg-gray-50' : ''} -mx-4 px-4 py-1 rounded-lg transition-colors`}
        onClick={() => hasExpandableContent && setIsExpanded(!isExpanded)}
      >
        {/* Item Image - small for order display */}
        {item.image_url && (
          <div className="w-12 h-12 rounded-lg overflow-hidden flex-shrink-0">
            <Image
              src={item.image_url}
              alt={item.name}
              width={48}
              height={48}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Item Details */}
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-gray-900 text-base">{item.name}</h3>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-gray-600">x{item.quantity}</p>
            {isStructuredMenu && hasCourses && (
              <p className="text-xs text-gray-400 mt-0.5">
                {item.courses?.reduce((total, course) => total + course.selectedItems.length, 0)} {t('dishesSelected')}
              </p>
            )}
            {hasOptions && !isStructuredMenu && (
              <p className="text-xs text-gray-400 mt-0.5">
                +{item.options?.length || 0} {t('optionsLabel')}
              </p>
            )}
          </div>
        </div>

        {/* Price - only show if showPrice is true */}
        {showPrice && (
          <div className="text-right">
            <p className="font-medium text-gray-900 text-base">{formatCurrency(totalItemPrice)}</p>
          </div>
        )}

        {/* Expand Arrow - only show if there is expandable content */}
        <div className="ml-1 w-4 flex justify-center">
          {hasExpandableContent && (
            isExpanded ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )
          )}
        </div>
      </div>

      {/* Expandable Details */}
      {hasExpandableContent && isExpanded && (
        <div className="mt-3 space-y-3">
          {/* Regular item options */}
          {hasOptions && !isStructuredMenu && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium text-gray-900">{t('selectedOptionsTitle')}</h4>
              {item.options?.map((option, index) => (
                <div key={index} className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">
                    {option.optionName}
                    {option.quantity > 1 && ` (x${option.quantity})`}
                  </span>
                  {showPrice && (
                    <span className="text-gray-700 text-sm">
                      +{formatCurrency(option.priceAdjustment * option.quantity)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Structured menu courses */}
          {isStructuredMenu && hasCourses && (
            <div className="space-y-3">
              {item.courses?.map((course, courseIndex) => (
                <div key={courseIndex} className="space-y-2">
                  <h5 className="text-sm font-medium text-gray-800">{course.name}</h5>
                  {course.selectedItems.map((selectedItem, itemIndex) => (
                    <div key={itemIndex} className="ml-2 space-y-1">
                      <div className="text-sm text-gray-700">• {selectedItem.name}</div>
                      {/* Item options within structured menu */}
                      {selectedItem.options && selectedItem.options.length > 0 && (
                        <div className="ml-6 space-y-1">
                          {selectedItem.options.map((option, optionIndex) => (
                            <div key={optionIndex} className="flex justify-between items-center text-xs">
                              <span className="text-gray-600">
                                {option.optionName}
                                {option.quantity > 1 && ` (x${option.quantity})`}
                              </span>
                              {showPrice && option.priceAdjustment !== 0 && (
                                <span className="text-gray-600 text-xs">
                                  {option.priceAdjustment > 0 ? '+' : ''}{formatCurrency(option.priceAdjustment * option.quantity)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
