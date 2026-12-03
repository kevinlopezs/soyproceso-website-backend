// Copia de soyproceso-website/src/components/juego-bienestar/casos.json (el juego y el servidor usan los mismos datos).
// No editar a mano: npm run juego:sync-datos
export const JUEGO = {
  "version": 1,
  "billeteraInicial": 100,
  "saludInicial": 80,
  "umbrales": { "best": 65, "ana": 35 },
  "casos": [
    {
      "id": 1,
      "hora": "06:45 a. m.",
      "etiqueta": "Inicio de jornada",
      "titulo": "El arranque en frío",
      "pilares": "Higiene del sueño y alimentación consciente",
      "escena": "habitacion",
      "momento": "amanecer",
      "escenario": "Son las 6:45 a. m. Te acostaste tarde viendo series y acaba de sonar la alarma. Vas con el tiempo justo para salir o conectarte. ¿En qué inviertes tus primeros puntos?",
      "pensamiento": "Cinco minutitos más… ¿o me levanto ya?",
      "opciones": [
        {
          "letra": "A",
          "texto": "Posponer 3 veces la alarma, salir sin desayunar y tomar 2 cafés cargados en ayunas para despertar.",
          "costo": 10,
          "delta": -25,
          "calidad": "toxic",
          "pilar": "sueno",
          "titulo": "¡Préstamo con intereses altísimos!",
          "impactoPilar": "Sabotea la alimentación consciente y agrava la deuda de sueño.",
          "efectoDomino": "A las 10:00 a. m. llega el pico de cortisol: irritabilidad y poca tolerancia ante cualquier imprevisto del equipo.",
          "nota": "Gastaste pocos puntos, pero le pediste energía prestada a tu sistema nervioso. El café en ayunas no reemplaza el descanso ni el combustible real del cerebro."
        },
        {
          "letra": "B",
          "texto": "Levantarte a la primera, tomar un vaso de agua, desayunar algo rápido con proteína y hacer 2 minutos de respiración.",
          "costo": 30,
          "delta": 20,
          "calidad": "healthy",
          "pilar": "alimentacion",
          "titulo": "¡Inversión inteligente en tu tanque!",
          "impactoPilar": "Activa el metabolismo con alimentación consciente y regula el sistema nervioso desde el primer minuto.",
          "efectoDomino": "Llegas con claridad mental y paciencia, y contagias calma al iniciar las reuniones.",
          "nota": "Invertir 30 puntos temprano parece costoso, pero estabiliza tu glucosa y tu atención durante toda la mañana."
        },
        {
          "letra": "C",
          "texto": "Quedarte 15 minutos en la cama revisando redes y noticias pesadas, y empezar a trabajar en pijama sin comer.",
          "costo": 5,
          "delta": -20,
          "calidad": "warning",
          "pilar": "sueno",
          "titulo": "Sobreestimulación antes de empezar",
          "impactoPilar": "Afecta la gestión emocional y borra la frontera entre descanso y trabajo.",
          "efectoDomino": "Empiezas el día con fatiga mental y la sensación de que no te rinde el tiempo; respondes mensajes en piloto automático.",
          "nota": "Ahorrar puntos quedándote en la cama con pantallas satura la dopamina y te deja con el pensamiento lento antes de abrir el primer correo."
        }
      ]
    },
    {
      "id": 2,
      "hora": "12:30 p. m.",
      "etiqueta": "Mitad de jornada",
      "titulo": "El correo bomba del mediodía",
      "pilares": "Sana convivencia y alimentación consciente",
      "escena": "oficina",
      "momento": "mediodia",
      "companero": true,
      "escenario": "Tienes mucha hambre y vas a salir a almorzar. Justo en ese segundo un compañero te escribe: «¿Me ayudas YA con este cuadro urgente que pidió el jefe?», aunque él tuvo toda la mañana para hacerlo. ¿Qué haces?",
      "pensamiento": "Me muero de hambre… pero si digo que no, ¿qué pensará?",
      "dialogoCompanero": "¿Me ayudas ya con este cuadro urgente? Lo pidió el jefe.",
      "opciones": [
        {
          "letra": "A",
          "texto": "Decir «Sí, dale» para evitar conflictos, pedir un domicilio y almorzar en 10 minutos frente al computador.",
          "costo": 15,
          "delta": -20,
          "calidad": "warning",
          "pilar": "limites",
          "titulo": "Complacer a otros vaciando tu propio tanque",
          "impactoPilar": "Sacrificas la alimentación consciente y postergas tus necesidades básicas por falta de límites.",
          "efectoDomino": "Evitas una charla incómoda, pero acumulas resentimiento silencioso y en la tarde tu rendimiento cae.",
          "nota": "Comer frente a la pantalla impide la desconexión mental y favorece molestias digestivas y psicosomáticas."
        },
        {
          "letra": "B",
          "texto": "Respirar y responder con amabilidad: «Con gusto te apoyo a la 1:30 p. m., apenas regrese de almorzar», y desconectarte para comer.",
          "costo": 35,
          "delta": 25,
          "calidad": "healthy",
          "pilar": "limites",
          "titulo": "¡Límites sanos, clima laboral sano!",
          "impactoPilar": "Proteges la alimentación consciente y fortaleces la sana convivencia con comunicación asertiva.",
          "efectoDomino": "Le muestras al equipo que el tiempo de descanso se respeta, y vuelves con energía renovada.",
          "nota": "Poner un límite con respeto cuesta esfuerzo emocional, pero es la vacuna más efectiva contra el agotamiento laboral."
        },
        {
          "letra": "C",
          "texto": "Contestarle seco y molesto: «Siempre dejas todo para última hora», aunque al final igual le haces el favor.",
          "costo": 25,
          "delta": -30,
          "calidad": "toxic",
          "pilar": "convivencia",
          "titulo": "Doble pérdida: sin almuerzo y con mal clima",
          "impactoPilar": "Deteriora la sana convivencia y muestra desbordamiento emocional.",
          "efectoDomino": "Fracturas la relación con tu compañero, generas tensión en el área y tampoco descansaste.",
          "nota": "Cuando estamos fatigados perdemos el filtro emocional. No hay convivencia sana sin autocuidado personal."
        }
      ]
    },
    {
      "id": 3,
      "hora": "04:00 p. m.",
      "etiqueta": "Valle de energía",
      "titulo": "La pared de las 4:00 p. m.",
      "pilares": "Actividad física y gestión del estrés",
      "escena": "oficina",
      "momento": "tarde",
      "escenario": "Llevas más de 3 horas sentado en la misma posición. Sientes el cuello rígido, un dolor de cabeza leve y lees un correo tres veces sin entenderlo. Son señales de fatiga normal. ¿Cómo inviertes tu energía?",
      "pensamiento": "Leí este correo tres veces y no entiendo nada…",
      "opciones": [
        {
          "letra": "A",
          "texto": "Comer un dulce o tomar una bebida energizante para aguantar y seguir derecho sin pararte hasta las 6:30 p. m.",
          "costo": 10,
          "delta": -25,
          "calidad": "toxic",
          "pilar": "pausas",
          "titulo": "Ignorar las alertas tempranas",
          "impactoPilar": "Bloquea las pausas activas y somete al cuerpo a picos de azúcar y cafeína.",
          "efectoDomino": "Aumentan los errores, los reprocesos y el mal humor al final de la tarde.",
          "nota": "La fatiga normal es una señal para detenerse. Si la tapas con azúcar o energizantes, empujas el cuerpo hacia la fatiga crónica."
        },
        {
          "letra": "B",
          "texto": "Levantarte 5 minutos, mover cuello y hombros, tomar agua y priorizar solo las 2 tareas críticas del día.",
          "costo": 25,
          "delta": 20,
          "calidad": "healthy",
          "pilar": "pausas",
          "titulo": "¡Micro-rutina vitamínica activada!",
          "impactoPilar": "Integra actividad física y gestión del estrés con una priorización realista.",
          "efectoDomino": "Oxigenas el cerebro, reduces la tensión muscular y cierras la jornada con sensación de logro.",
          "nota": "Cinco minutos de movimiento y priorización devuelven la atención sin necesidad de alargar la jornada."
        },
        {
          "letra": "C",
          "texto": "Escribirle a un compañero de confianza, reírse 3 minutos, estirar juntos y retomar el cierre.",
          "costo": 30,
          "delta": 25,
          "calidad": "healthy",
          "pilar": "convivencia",
          "titulo": "¡Pausa activa compartida!",
          "impactoPilar": "Combina sana convivencia, gestión emocional y actividad física en una sola acción.",
          "efectoDomino": "Recargas tu tanque y el de un compañero, y fortaleces la red de apoyo del equipo.",
          "nota": "El humor sano y una conexión breve con otros amortiguan el estrés acumulado en las horas pico."
        }
      ]
    },
    {
      "id": 4,
      "hora": "09:45 p. m.",
      "etiqueta": "Cierre y recuperación",
      "titulo": "La trampa nocturna",
      "pilares": "Higiene del sueño y desconexión digital",
      "escena": "habitacion",
      "momento": "noche",
      "escenario": "Son las 9:45 p. m. Ya estás en la cama y llega una notificación del grupo del trabajo sobre un tema pendiente para mañana. ¿Cuál es tu última jugada del día?",
      "pensamiento": "Otra notificación del trabajo… ¿la abro o no?",
      "opciones": [
        {
          "letra": "A",
          "texto": "Silenciar las notificaciones del trabajo, dejar el celular lejos de la cama y asegurar 7 horas de sueño.",
          "costo": 20,
          "delta": 25,
          "calidad": "healthy",
          "pilar": "desconexion",
          "titulo": "¡Desconexión real, reparación real!",
          "impactoPilar": "Cumple el pilar maestro del sueño y protege tu derecho a la desconexión laboral.",
          "efectoDomino": "Mañana llegarás en tu mejor versión, con estabilidad emocional y empatía para tu equipo.",
          "nota": "Durante el sueño profundo el cerebro se limpia y consolida la memoria. Sin sueño reparador, ningún otro hábito sostiene el bienestar."
        },
        {
          "letra": "B",
          "texto": "Abrir el mensaje, quedarte dándole vueltas, responder correos desde la cama y dormirte a la 1:00 a. m.",
          "costo": 5,
          "delta": -30,
          "calidad": "toxic",
          "pilar": "desconexion",
          "titulo": "Autopista directa a la fatiga crónica",
          "impactoPilar": "Destruye la higiene del sueño y mantiene el estado de alerta en la cama.",
          "efectoDomino": "Mañana serás un foco de tensión: pensamiento lento, hipersensibilidad y desgaste con los demás.",
          "nota": "Responder mensajes en la cama le enseña al cerebro que tu lugar de descanso es una oficina. Así empieza el insomnio."
        },
        {
          "letra": "C",
          "texto": "No responder el mensaje, pero quedarte hasta medianoche viendo videos cortos para distraer la mente.",
          "costo": 15,
          "delta": -15,
          "calidad": "warning",
          "pilar": "sueno",
          "titulo": "Falso descanso",
          "impactoPilar": "La luz de la pantalla inhibe la melatonina y fragmenta la calidad del sueño.",
          "efectoDomino": "Aunque no trabajaste, amaneces con pesadez y menos ganas de colaborar con otros.",
          "nota": "Ver videos hasta tarde es un intento de recuperar tiempo libre, pero le roba horas de reparación a tu cerebro."
        }
      ]
    }
  ],
  "estados": {
    "best": {
      "nombre": "Tu mejor versión",
      "corto": "Equilibrio físico, mental y social",
      "titulo": "¡Misión cumplida! Mantuviste tu mejor versión",
      "subtitulo": "Invertiste tu energía con inteligencia preventiva y protegiste el clima de tu equipo.",
      "insight": "Gastaste puntos en poner límites, hacer pausas y descansar, y esa inversión evitó la deuda biológica. Cierras la semana con cansancio normal, mente clara y relaciones sanas."
    },
    "ana": {
      "nombre": "Fatiga normal",
      "corto": "Pensamiento lento y baja atención",
      "titulo": "Alerta preventiva: estás en fatiga normal",
      "subtitulo": "Ahorraste puntos en algunos momentos, pero tu cuerpo ya muestra señales de desgaste.",
      "insight": "Aparecen la baja atención, el pensamiento lento y menos motivación. Estás a tiempo de aplicar micro-rutinas antes de cruzar la línea hacia la fatiga crónica."
    },
    "pablo": {
      "nombre": "Fatiga crónica",
      "corto": "Modo zombi, irritabilidad e insomnio",
      "titulo": "¡Código rojo! Vas hacia la fatiga crónica",
      "subtitulo": "Ahorrar puntos con hábitos baratos creó una deuda con tu salud.",
      "insight": "Elegir siempre lo más barato es una deuda falsa con tu cuerpo: inestabilidad emocional, insomnio, síntomas físicos y deterioro del clima laboral."
    }
  },
  "recomendaciones": {
    "sueno": {
      "titulo": "Higiene del sueño",
      "acciones": [
        "Pon una alarma para acostarte, no solo para levantarte: apunta a 7 horas.",
        "Deja el celular cargando fuera de la habitación desde 30 minutos antes de dormir.",
        "Levántate a la primera alarma y toma un vaso de agua antes de mirar el celular."
      ]
    },
    "alimentacion": {
      "titulo": "Alimentación consciente",
      "acciones": [
        "Desayuna algo con proteína antes del primer café.",
        "Almuerza lejos de la pantalla, aunque sean 20 minutos.",
        "Ten agua a la mano y una fruta para la tarde en lugar de dulces."
      ]
    },
    "limites": {
      "titulo": "Límites asertivos",
      "acciones": [
        "Usa la fórmula «Con gusto te ayudo a las [hora], ahora estoy en [necesidad]».",
        "Bloquea tu hora de almuerzo en el calendario como una reunión.",
        "Antes de decir que sí, pregúntate: ¿qué dejo de hacer por esto?"
      ]
    },
    "convivencia": {
      "titulo": "Sana convivencia",
      "acciones": [
        "Cuando sientas rabia, respira 3 veces antes de responder un mensaje.",
        "Habla de los hechos, no de la persona: «Me llegó tarde el cuadro» en lugar de «siempre haces lo mismo».",
        "Busca una pausa corta con un compañero de confianza en el día."
      ]
    },
    "pausas": {
      "titulo": "Pausas activas",
      "acciones": [
        "Cada 90 minutos levántate 5 minutos: cuello, hombros y espalda.",
        "A las 4:00 p. m. elige solo las 2 tareas críticas que faltan.",
        "Cambia el energizante por agua y una caminata corta."
      ]
    },
    "desconexion": {
      "titulo": "Desconexión digital",
      "acciones": [
        "Silencia los grupos de trabajo después de tu horario.",
        "Si algo te preocupa en la noche, escríbelo en papel para mañana y suéltalo.",
        "Acuerda con tu equipo un horario de respuesta: la Ley 2191 de 2022 protege tu desconexión."
      ]
    }
  }
} as const;
