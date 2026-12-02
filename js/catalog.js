export const SLOT_INTERVAL = 30;

export const DEFAULT_SERVICES = [
    {
        id: "corte",
        name: "Corte masculino",
        description: "Corte tradicional ou moderno",
        price: 35,
        duration: 30,
        active: true
    },
    {
        id: "barba",
        name: "Barba",
        description: "Modelagem e acabamento",
        price: 25,
        duration: 30,
        active: true
    },
    {
        id: "corte-barba",
        name: "Corte + Barba",
        description: "Experiência completa",
        price: 55,
        duration: 30,
        active: true
    }
];

export const DEFAULT_PROFESSIONALS = [
    { id: "joao", name: "João", active: true },
    { id: "lucas", name: "Lucas", active: true },
    { id: "yawan", name: "Yawan", active: true },
    { id: "vini", name: "Vini", active: true }
];

function normalizeActive(value) {
    if (value === undefined) return true;
    if (typeof value !== "boolean") {
        throw new TypeError("O status do item precisa ser verdadeiro ou falso.");
    }

    return value;
}

function normalizeCollection(value, defaults, normalizeItem) {
    if (value === null || value === undefined) {
        return defaults.map(item => ({ ...item }));
    }

    if (typeof value !== "object" || Array.isArray(value)) {
        throw new TypeError("A lista de configurações está em um formato inválido.");
    }

    return Object.entries(value).map(([id, item]) => {
        if (!id || !item || typeof item !== "object" || Array.isArray(item)) {
            throw new TypeError("Um item da lista de configurações está inválido.");
        }

        return normalizeItem(id, item);
    });
}

export function normalizeProfessionals(value) {
    return normalizeCollection(value, DEFAULT_PROFESSIONALS, (id, item) => {
        const name = typeof item.name === "string" ? item.name.trim() : "";

        if (!name) {
            throw new TypeError("Um profissional está sem nome.");
        }

        return {
            id,
            name,
            active: normalizeActive(item.active)
        };
    });
}

export function normalizeServices(value) {
    return normalizeCollection(value, DEFAULT_SERVICES, (id, item) => {
        const name = typeof item.name === "string" ? item.name.trim() : "";
        const description =
            typeof item.description === "string" ? item.description.trim() : "";
        const price = Number(item.price);
        const duration = Number(item.duration);

        if (!name || !Number.isFinite(price) || price < 0) {
            throw new TypeError("Um serviço tem nome ou preço inválido.");
        }

        if (
            !Number.isInteger(duration) ||
            duration < SLOT_INTERVAL ||
            duration % SLOT_INTERVAL !== 0
        ) {
            throw new TypeError(
                `A duração dos serviços precisa ser múltipla de ${SLOT_INTERVAL} minutos.`
            );
        }

        return {
            id,
            name,
            description,
            price,
            duration,
            active: normalizeActive(item.active)
        };
    });
}
