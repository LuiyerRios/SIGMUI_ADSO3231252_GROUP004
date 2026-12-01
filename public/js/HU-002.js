/* Descripción: Manejo del evento submit, validaciones en cliente y envío del registro a POST /signup
 */

// Requisitos de la contraseña: actualiza las barras y los textos al escribir
const passwordRules = {
    length: (value) => value.length >= 8,
    upper: (value) => /[A-Z]/.test(value),
    number: (value) => /[0-9]/.test(value),
    symbol: (value) => /[^A-Za-z0-9]/.test(value)
};

function updatePasswordRules() {
    const value = document.getElementById("password").value;
    let passed = 0;

    document.querySelectorAll("[data-rule]").forEach((item) => {
        const isMet = passwordRules[item.dataset.rule](value);
        if (isMet) passed++;
        item.textContent = `${isMet ? "✓" : "○"} ${item.dataset.label}`;
        item.classList.toggle("text-success", isMet);
    });

    document.querySelectorAll("[data-strength-bar]").forEach((bar, index) => {
        bar.classList.toggle("bg-brand-tech", index < passed);
        bar.classList.toggle("bg-track", index >= passed);
    });
}

document.getElementById("password").addEventListener("input", updatePasswordRules);

document.getElementById("registro-form").addEventListener("submit", async function(e) {
    // 1. Prevenir que el formulario se envíe de forma tradicional (recarga de página)
    e.preventDefault(); 

    // 2. Captura de los valores desde el DOM
    const formData = {
        full_name: document.getElementById("full_name").value.trim(),
        email: document.getElementById("email_address").value.trim(),
        phone: document.getElementById("phone_number").value.trim(),
        password: document.getElementById("password").value,
        confirm: document.getElementById("confirm_password").value,
        terms: document.getElementById("terms").checked,
        // HU-002 (#36): primer vehículo de la cuenta
        vehicle_type: document.getElementById("vehicle_type").value,
        plate: document.getElementById("plate").value.toUpperCase().replace(/[\s-]/g, "")
    };

    const errorDiv = document.getElementById("mensaje-feedback");
    const submitButton = this.querySelector("button[type=submit]");
    const showMessage = (text, color) => {
        errorDiv.textContent = text;
        errorDiv.style.color = color;
    };

    // 3. VALIDACIONES (las mismas que revisa el servidor)
    if (!passwordRules.length(formData.password)) {
        return showMessage("Password must have at least 8 characters.", "red");
    }
    if (!passwordRules.upper(formData.password)) {
        return showMessage("Password must include an uppercase letter.", "red");
    }
    if (!passwordRules.number(formData.password)) {
        return showMessage("Password must include a number.", "red");
    }
    if (formData.password !== formData.confirm) {
        return showMessage("Passwords do not match.", "red");
    }
    // Misma regla de placa por tipo que el servidor (src/utils/vehicleTypes.js)
    const plateOk = formData.vehicle_type === "Bicycle"
        ? /^[A-Z0-9]{4,12}$/.test(formData.plate)
        : formData.vehicle_type === "Motorcycle" || formData.vehicle_type === "Other"
            ? /^[A-Z]{3}\d{2}[A-Z0-9]$/.test(formData.plate)
            : /^[A-Z]{3}\d{3}$/.test(formData.plate);
    if (!plateOk) {
        return showMessage("License plate format not recognized.", "red");
    }

    // 4. ENVÍO AL SERVIDOR: guarda el usuario en la base de datos
    showMessage("Creating your account...", "blue");
    submitButton.disabled = true;

    try {
        const response = await fetch("/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(formData)
        });
        const result = await response.json();

        if (response.ok) {
            showMessage(result.message, "green");
            // Migración 008: directo a verificar la cuenta (correo, SMS o WhatsApp)
            if (result.redirect) {
                window.location.href = result.redirect;
                return;
            }
            this.reset();
            updatePasswordRules();
        } else {
            showMessage(result.error, "red");
        }
    } catch (err) {
        // Manejo de errores de conexión o de red
        showMessage("We were unable to process your registration at this time. Please try again in a few minutes.", "red");
        console.error("Detalle del error:", err);
    } finally {
        submitButton.disabled = false;
    }
});
// HU-002 (#36): la etiqueta del campo cambia para bicicletas (número de serie) y motos
(function () {
    const type = document.getElementById("vehicle_type");
    const label = document.querySelector('label[for="plate"]');
    const plate = document.getElementById("plate");
    if (!type || !label || !plate) return;
    const sync = () => {
        label.textContent = type.value === "Bicycle" ? "Bicycle serial"
            : type.value === "Motorcycle" ? "Plate (ABC12D / ABC123)" : "Plate (ABC123)";
        plate.maxLength = type.value === "Bicycle" ? 12 : 6;
    };
    type.addEventListener("change", sync);
    // Al limpiar el formulario tras registrarse, la etiqueta vuelve a la del carro
    document.getElementById("registro-form").addEventListener("reset", () => setTimeout(sync, 0));
    plate.addEventListener("input", () => { plate.value = plate.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
    sync();
})();
