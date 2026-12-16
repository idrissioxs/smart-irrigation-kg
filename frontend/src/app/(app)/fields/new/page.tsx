"use client";

import { useRouter } from "next/navigation";
import FieldForm from "@/components/FieldForm";
import { Card, PageHeader } from "@/components/ui";
import { useToast } from "@/lib/hooks";

export default function NewFieldPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Новое поле" subtitle="Параметры используются движком рекомендаций (FAO-56)." />
      <Card className="p-5 sm:p-6">
        <FieldForm
          onSaved={(f) => {
            toast("Поле создано");
            router.push(`/fields/${f.id}`);
          }}
        />
      </Card>
    </>
  );
}
