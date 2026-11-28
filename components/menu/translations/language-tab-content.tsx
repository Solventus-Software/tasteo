"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type LanguageCode, DEFAULT_LANGUAGE, getLanguageDisplayName } from "@/lib/types/languages";

interface LanguageTabContentProps {
  languageCode: LanguageCode;
  languageName: string;
  name: string;
  description?: string;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onClear?: () => void;
  nameError?: string;
  descriptionError?: string;
  isDefault?: boolean;
  entityType?: "category" | "product" | "item" | "menu";
  defaultLanguageName?: string;
}

export function LanguageTabContent({
  languageCode,
  languageName,
  name,
  description,
  onNameChange,
  onDescriptionChange,
  onClear,
  nameError,
  descriptionError,
  isDefault = false,
  entityType = "category",
  defaultLanguageName,
}: LanguageTabContentProps) {
  const t = useTranslations("menu.translations");

  const getPlaceholder = (field: "name" | "description") => {
    if (isDefault) {
      if (field === "name") {
        if (entityType === "category") {
          return t("placeholders.categoryName");
        } else if (entityType === "menu") {
          return t("placeholders.menuName");
        } else {
          return t("placeholders.productName");
        }
      } else {
        if (entityType === "category") {
          return t("placeholders.categoryDescription");
        } else if (entityType === "menu") {
          return t("placeholders.menuDescription");
        } else {
          return t("placeholders.productDescription");
        }
      }
    } else {
      return field === "name"
        ? t("placeholders.nameInLanguage", { language: languageName })
        : t("placeholders.descriptionInLanguage", { language: languageName });
    }
  };

  return (
    <div className="space-y-4 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">
            {languageName}
          </h3>
          <p className="text-sm text-muted-foreground">
            {isDefault
              ? t("defaultLanguage")
              : t("translationLanguage", { language: languageName })}
          </p>
        </div>
        {!isDefault && onClear && (name || description) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="text-destructive hover:text-destructive/90"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            {t("clearTranslation")}
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {/* Name Field */}
        <div className="space-y-2">
          <Label htmlFor={`name-${languageCode}`}>
            {t("name")} {isDefault && <span className="text-destructive">{t("nameRequired")}</span>}
          </Label>
          <Input
            id={`name-${languageCode}`}
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={getPlaceholder("name")}
            className={nameError ? "border-destructive" : ""}
          />
          {nameError && (
            <p className="text-sm text-destructive">{nameError}</p>
          )}
        </div>

        {/* Description Field */}
        <div className="space-y-2">
          <Label htmlFor={`description-${languageCode}`}>
            {t("descriptionLabel")}
          </Label>
          <Textarea
            id={`description-${languageCode}`}
            value={description || ""}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder={getPlaceholder("description")}
            rows={4}
            className={descriptionError ? "border-destructive" : ""}
          />
          {descriptionError && (
            <p className="text-sm text-destructive">{descriptionError}</p>
          )}
        </div>
      </div>

      <div className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
        <p>
          {t("note", { defaultLanguage: defaultLanguageName || getLanguageDisplayName(DEFAULT_LANGUAGE) })}
        </p>
      </div>
    </div>
  );
}
