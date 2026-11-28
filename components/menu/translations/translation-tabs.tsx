"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageTabContent } from "./language-tab-content";
import { TranslationStatusBadge } from "./translation-status-badge";
import {
  type LanguageCode,
  getLanguageDisplayName,
  getLanguageCountryCode,
  DEFAULT_LANGUAGE,
} from "@/lib/types/languages";
import { FlagIcon } from "@/components/ui/flag-icon";
import { CheckCircle2, Circle } from "lucide-react";
import { useTranslations } from "next-intl";

export interface TranslationData {
  language_code: LanguageCode;
  name: string;
  description?: string;
}

interface TranslationTabsProps {
  // Default language data (Spanish/primary)
  defaultName: string;
  defaultDescription?: string;
  onDefaultNameChange: (value: string) => void;
  onDefaultDescriptionChange: (value: string) => void;
  defaultNameError?: string;
  defaultDescriptionError?: string;

  // Translation data for other languages
  translations: TranslationData[];
  onTranslationChange: (languageCode: LanguageCode, field: "name" | "description", value: string) => void;
  onTranslationClear: (languageCode: LanguageCode) => void;

  // Supported languages for this restaurant
  supportedLanguages: LanguageCode[];
  defaultLanguage?: LanguageCode;
  
  // Entity type for placeholders
  entityType?: "category" | "product" | "item" | "menu";
}

export function TranslationTabs({
  defaultName,
  defaultDescription,
  onDefaultNameChange,
  onDefaultDescriptionChange,
  defaultNameError,
  defaultDescriptionError,
  translations,
  onTranslationChange,
  onTranslationClear,
  supportedLanguages,
  defaultLanguage = DEFAULT_LANGUAGE,
  entityType = "category",
}: TranslationTabsProps) {
  // Get or create translation data for each supported language
  const getTranslation = (langCode: LanguageCode): TranslationData => {
    const existing = translations.find((t) => t.language_code === langCode);
    if (existing) return existing;
    return { language_code: langCode, name: "", description: "" };
  };

  // Check if a language has any translation data
  const hasTranslation = (langCode: LanguageCode): boolean => {
    const translation = getTranslation(langCode);
    return !!(translation.name || translation.description);
  };

  const t = useTranslations("menu.translations");

  // Use controlled state for active tab to ensure it updates when defaultLanguage changes
  const [activeTab, setActiveTab] = useState<LanguageCode>(defaultLanguage);
  const [prevDefaultLanguage, setPrevDefaultLanguage] = useState(defaultLanguage);
  if (defaultLanguage !== prevDefaultLanguage) {
    setPrevDefaultLanguage(defaultLanguage);
    setActiveTab(defaultLanguage);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">{t("title")}</h3>
          <p className="text-sm text-muted-foreground">
            {t("description")}
          </p>
        </div>
        <TranslationStatusBadge
          completedCount={translations.filter((t) => t.name).length}
          totalCount={supportedLanguages.filter((lang) => lang !== defaultLanguage).length}
          variant="detailed"
        />
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as LanguageCode)} className="w-full">
        <TabsList className="w-full justify-start overflow-x-auto">
          {/* Default Language Tab */}
          <TabsTrigger value={defaultLanguage} className="gap-2">
            <FlagIcon
              countryCode={getLanguageCountryCode(defaultLanguage)}
              className="w-5 h-4 object-cover rounded-sm"
              alt={getLanguageDisplayName(defaultLanguage)}
            />
            <span>{getLanguageDisplayName(defaultLanguage)}</span>
            <CheckCircle2 className="h-3 w-3 text-green-600" />
          </TabsTrigger>

          {/* Other Language Tabs */}
          {supportedLanguages
            .filter((lang) => lang !== defaultLanguage)
            .map((lang) => (
              <TabsTrigger key={lang} value={lang} className="gap-2">
                <FlagIcon
                  countryCode={getLanguageCountryCode(lang)}
                  className="w-5 h-4 object-cover rounded-sm"
                  alt={getLanguageDisplayName(lang)}
                />
                <span>{getLanguageDisplayName(lang)}</span>
                {hasTranslation(lang) ? (
                  <CheckCircle2 className="h-3 w-3 text-green-600" />
                ) : (
                  <Circle className="h-3 w-3 text-gray-400" />
                )}
              </TabsTrigger>
            ))}
        </TabsList>

        {/* Default Language Content */}
        <TabsContent value={defaultLanguage}>
          <LanguageTabContent
            languageCode={defaultLanguage}
            languageName={getLanguageDisplayName(defaultLanguage)}
            name={defaultName}
            description={defaultDescription}
            onNameChange={onDefaultNameChange}
            onDescriptionChange={onDefaultDescriptionChange}
            nameError={defaultNameError}
            descriptionError={defaultDescriptionError}
            isDefault={true}
            entityType={entityType}
            defaultLanguageName={getLanguageDisplayName(defaultLanguage)}
          />
        </TabsContent>

        {/* Other Language Contents */}
        {supportedLanguages
          .filter((lang) => lang !== defaultLanguage)
          .map((lang) => {
            const translation = getTranslation(lang);
            return (
              <TabsContent key={lang} value={lang}>
                <LanguageTabContent
                  languageCode={lang}
                  languageName={getLanguageDisplayName(lang)}
                  name={translation.name}
                  description={translation.description}
                  onNameChange={(value) => onTranslationChange(lang, "name", value)}
                  onDescriptionChange={(value) =>
                    onTranslationChange(lang, "description", value)
                  }
                  onClear={() => onTranslationClear(lang)}
                  isDefault={false}
                  entityType={entityType}
                  defaultLanguageName={getLanguageDisplayName(defaultLanguage)}
                />
              </TabsContent>
            );
          })}
      </Tabs>
    </div>
  );
}
