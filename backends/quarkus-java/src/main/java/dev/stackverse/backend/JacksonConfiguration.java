package dev.stackverse.backend;

import io.quarkus.jackson.JsonMapperBuilderCustomizer;
import jakarta.inject.Singleton;
import tools.jackson.databind.cfg.CoercionAction;
import tools.jackson.databind.cfg.CoercionInputShape;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.type.LogicalType;

@Singleton
class JacksonConfiguration implements JsonMapperBuilderCustomizer {
    @Override
    public void customize(JsonMapper.Builder builder) {
        builder.withCoercionConfig(
                LogicalType.Textual,
                textualCoercion -> {
                    textualCoercion.setCoercion(CoercionInputShape.Integer, CoercionAction.Fail);
                    textualCoercion.setCoercion(CoercionInputShape.Float, CoercionAction.Fail);
                    textualCoercion.setCoercion(CoercionInputShape.Boolean, CoercionAction.Fail);
                });
    }
}
